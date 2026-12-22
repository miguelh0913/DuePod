"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { DeadlineDTO, DeadlineType } from "@/lib/deadlines/validation";
import type { MoodLabel } from "@/lib/mood/engine";
import { SyllabusUploader } from "./syllabus-uploader";

const DEADLINE_TYPES: DeadlineType[] = ["exam", "lab", "project", "quiz"];

interface DeadlineTrackerProps {
	onUnauthenticated?: () => void;
}

export function DeadlineTracker({ onUnauthenticated }: DeadlineTrackerProps) {
	const [deadlines, setDeadlines] = useState<DeadlineDTO[]>([]);
	const [mood, setMood] = useState<MoodLabel>("Chill");
	const [stressPct, setStressPct] = useState(0);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const [title, setTitle] = useState("");
	const [type, setType] = useState<DeadlineType>("exam");
	const [dueAtLocal, setDueAtLocal] = useState("");
	const [weightPct, setWeightPct] = useState("10");

	const loadDeadlines = useCallback(async () => {
		try {
			setError(null);
			const response = await fetch("/api/deadlines", { cache: "no-store" });
			if (response.status === 401) {
				onUnauthenticated?.();
				return;
			}
			const data = (await response.json()) as {
				deadlines?: DeadlineDTO[];
				mood?: MoodLabel;
				stressPct?: number;
				error?: string;
			};

			if (!response.ok) {
				throw new Error(data.error ?? "Failed to load deadlines.");
			}

			setDeadlines(data.deadlines ?? []);
			setMood(data.mood ?? "Chill");
			setStressPct(data.stressPct ?? 0);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to load deadlines.",
			);
		} finally {
			setLoading(false);
		}
	}, [onUnauthenticated]);

	useEffect(() => {
		void loadDeadlines();
	}, [loadDeadlines]);

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);

		const parsedDate = new Date(dueAtLocal);
		if (!dueAtLocal || Number.isNaN(parsedDate.getTime())) {
			setError("Please enter a valid due date and time.");
			return;
		}

		const parsedWeight = Number(weightPct);
		if (
			!Number.isFinite(parsedWeight) ||
			parsedWeight < 0 ||
			parsedWeight > 100
		) {
			setError("Weight must be a number between 0 and 100.");
			return;
		}

		setSubmitting(true);
		try {
			const response = await fetch("/api/deadlines", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title,
					type,
					dueAt: parsedDate.toISOString(),
					weightPct: parsedWeight,
				}),
			});
			if (response.status === 401) {
				onUnauthenticated?.();
				return;
			}

			const data = (await response.json()) as { error?: string };
			if (!response.ok) {
				throw new Error(data.error ?? "Failed to create deadline.");
			}

			setTitle("");
			setType("exam");
			setDueAtLocal("");
			setWeightPct("10");
			await loadDeadlines();
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to create deadline.",
			);
		} finally {
			setSubmitting(false);
		}
	}

	async function handleToggleStatus(deadline: DeadlineDTO) {
		const nextStatus = deadline.status === "upcoming" ? "survived" : "upcoming";
		setError(null);
		setBusyId(deadline.id);

		try {
			const response = await fetch(`/api/deadlines/${deadline.id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: nextStatus }),
			});
			if (response.status === 401) {
				onUnauthenticated?.();
				return;
			}
			const data = (await response.json()) as { error?: string };
			if (!response.ok) {
				throw new Error(data.error ?? "Failed to update deadline.");
			}

			await loadDeadlines();
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to update deadline.",
			);
		} finally {
			setBusyId(null);
		}
	}

	async function handleDelete(deadlineId: string) {
		setError(null);
		setBusyId(deadlineId);

		try {
			const response = await fetch(`/api/deadlines/${deadlineId}`, {
				method: "DELETE",
			});
			if (response.status === 401) {
				onUnauthenticated?.();
				return;
			}
			if (!response.ok) {
				let message = "Failed to delete deadline.";
				try {
					const data = (await response.json()) as { error?: string };
					if (data.error) {
						message = data.error;
					}
				} catch {
					// Ignore non-JSON error bodies.
				}
				throw new Error(message);
			}

			await loadDeadlines();
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to delete deadline.",
			);
		} finally {
			setBusyId(null);
		}
	}

	return (
		<div>
			<section aria-labelledby="new-deadline-heading">
				<h2 id="new-deadline-heading">Add deadline</h2>
				<form onSubmit={handleSubmit}>
					<div>
						<label htmlFor="deadline-title">Title</label>
						<input
							id="deadline-title"
							name="title"
							type="text"
							required
							maxLength={200}
							value={title}
							onChange={(event) => setTitle(event.target.value)}
						/>
					</div>

					<div>
						<label htmlFor="deadline-type">Type</label>
						<select
							id="deadline-type"
							name="type"
							value={type}
							onChange={(event) => setType(event.target.value as DeadlineType)}
						>
							{DEADLINE_TYPES.map((option) => (
								<option key={option} value={option}>
									{option}
								</option>
							))}
						</select>
					</div>

					<div>
						<label htmlFor="deadline-due-at">Due date</label>
						<input
							id="deadline-due-at"
							name="dueAt"
							type="datetime-local"
							required
							value={dueAtLocal}
							onChange={(event) => setDueAtLocal(event.target.value)}
						/>
					</div>

					<div>
						<label htmlFor="deadline-weight">Weight (%)</label>
						<input
							id="deadline-weight"
							name="weightPct"
							type="number"
							required
							min={0}
							max={100}
							step="any"
							value={weightPct}
							onChange={(event) => setWeightPct(event.target.value)}
						/>
					</div>

					<button type="submit" disabled={submitting}>
						{submitting ? "Saving..." : "Create deadline"}
					</button>
				</form>
			</section>

			<SyllabusUploader
				onBatchCreated={() => void loadDeadlines()}
				onUnauthenticated={onUnauthenticated}
			/>

			{error ? <p role="alert">{error}</p> : null}

			<section aria-labelledby="deadlines-heading">
				<h2 id="deadlines-heading">Deadlines</h2>
				{loading ? (
					<p>Loading deadlines...</p>
				) : (
					<>
						<p>
							Mood: <strong>{mood}</strong> ({stressPct}% stress)
						</p>
						{deadlines.length === 0 ? (
							<p>No deadlines yet.</p>
						) : (
							<ul>
								{deadlines.map((deadline) => {
									const isBusy = busyId === deadline.id;
									return (
										<li key={deadline.id}>
											<strong>{deadline.title}</strong> ({deadline.courseCode} ·{" "}
											{deadline.type}) — due{" "}
											<time dateTime={deadline.dueAt}>
												{new Date(deadline.dueAt).toLocaleString()}
											</time>{" "}
											· {deadline.weightPct}% · {deadline.status}{" "}
											<button
												type="button"
												disabled={isBusy}
												onClick={() => void handleToggleStatus(deadline)}
											>
												{deadline.status === "upcoming"
													? "Mark survived"
													: "Mark upcoming"}
											</button>{" "}
											<button
												type="button"
												disabled={isBusy}
												onClick={() => void handleDelete(deadline.id)}
											>
												Delete
											</button>
										</li>
									);
								})}
							</ul>
						)}
					</>
				)}
			</section>
		</div>
	);
}
