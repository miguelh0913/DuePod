"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { DeadlineDTO, DeadlineType } from "@/lib/deadlines/validation";

const DEADLINE_TYPES: DeadlineType[] = ["exam", "lab", "project", "quiz"];

export function DeadlineTracker() {
	const [deadlines, setDeadlines] = useState<DeadlineDTO[]>([]);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [title, setTitle] = useState("");
	const [type, setType] = useState<DeadlineType>("exam");
	const [dueAtLocal, setDueAtLocal] = useState("");
	const [weightPct, setWeightPct] = useState("10");

	const loadDeadlines = useCallback(async () => {
		try {
			setError(null);
			const response = await fetch("/api/deadlines", { cache: "no-store" });
			const data = (await response.json()) as {
				deadlines?: DeadlineDTO[];
				error?: string;
			};

			if (!response.ok) {
				throw new Error(data.error ?? "Failed to load deadlines.");
			}

			setDeadlines(data.deadlines ?? []);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to load deadlines.",
			);
		} finally {
			setLoading(false);
		}
	}, []);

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

			{error ? <p role="alert">{error}</p> : null}

			<section aria-labelledby="deadlines-heading">
				<h2 id="deadlines-heading">Deadlines</h2>
				{loading ? (
					<p>Loading deadlines...</p>
				) : deadlines.length === 0 ? (
					<p>No deadlines yet.</p>
				) : (
					<ul>
						{deadlines.map((deadline) => (
							<li key={deadline.id}>
								<strong>{deadline.title}</strong> ({deadline.courseCode} ·{" "}
								{deadline.type}) — due{" "}
								<time dateTime={deadline.dueAt}>
									{new Date(deadline.dueAt).toLocaleString()}
								</time>{" "}
								· {deadline.weightPct}% · {deadline.status}
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	);
}
