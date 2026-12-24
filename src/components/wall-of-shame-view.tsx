"use client";

import { type FormEvent, useEffect, useState } from "react";
import type {
	CourseDTO,
	DeadlineDTO,
	DeadlineType,
} from "@/lib/deadlines/validation";
import type { MoodLabel } from "@/lib/mood/engine";
import {
	ALL_COURSES_FILTER,
	formatRelativeDue,
	formatWeight,
	type ShameDeadlineItem,
} from "@/lib/ui/duepod-view";
import type { CreateDeadlinePayload } from "./use-duepod-data";

const DEADLINE_TYPES: DeadlineType[] = ["exam", "lab", "project", "quiz"];

interface WallOfShameViewProps {
	items: ShameDeadlineItem[];
	courses: CourseDTO[];
	courseFilter: string;
	onCourseFilterChange: (courseId: string) => void;
	overdueCount: number;
	mood: MoodLabel;
	stressPct: number;
	loading: boolean;
	submitting: boolean;
	busyDeadlineId: string | null;
	selectedDeadlineId: string | null;
	onSelectDeadline: (id: string) => void;
	onCreateDeadline: (payload: CreateDeadlinePayload) => Promise<boolean>;
	onToggleStatus: (deadline: DeadlineDTO) => Promise<boolean>;
	onDeleteDeadline: (deadlineId: string) => Promise<boolean>;
	registerItemRef: (id: string, element: HTMLLIElement | null) => void;
}

export function WallOfShameView({
	items,
	courses,
	courseFilter,
	onCourseFilterChange,
	overdueCount,
	mood,
	stressPct,
	loading,
	submitting,
	busyDeadlineId,
	selectedDeadlineId,
	onSelectDeadline,
	onCreateDeadline,
	onToggleStatus,
	onDeleteDeadline,
	registerItemRef,
}: WallOfShameViewProps) {
	const [showAddForm, setShowAddForm] = useState(false);
	const [title, setTitle] = useState("");
	const [courseId, setCourseId] = useState("");
	const [type, setType] = useState<DeadlineType>("exam");
	const [dueAtLocal, setDueAtLocal] = useState("");
	const [weightPct, setWeightPct] = useState("10");
	const [formError, setFormError] = useState<string | null>(null);

	useEffect(() => {
		if (courses.length === 0) {
			setCourseId("");
			return;
		}
		setCourseId((current) => {
			if (current && courses.some((course) => course.id === current)) {
				return current;
			}
			return courses[0]?.id ?? "";
		});
	}, [courses]);

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setFormError(null);

		const trimmedTitle = title.trim();
		if (!trimmedTitle) {
			setFormError("Please enter a deadline title.");
			return;
		}

		const parsedDate = new Date(dueAtLocal);
		if (!dueAtLocal || Number.isNaN(parsedDate.getTime())) {
			setFormError("Please enter a valid due date and time.");
			return;
		}

		const parsedWeight = Number(weightPct);
		if (
			!Number.isFinite(parsedWeight) ||
			parsedWeight < 0 ||
			parsedWeight > 100
		) {
			setFormError("Weight must be a number between 0 and 100.");
			return;
		}

		const ok = await onCreateDeadline({
			title: trimmedTitle,
			type,
			dueAt: parsedDate.toISOString(),
			weightPct: parsedWeight,
			...(courseId ? { courseId } : {}),
		});

		if (ok) {
			setTitle("");
			setType("exam");
			setDueAtLocal("");
			setWeightPct("10");
			setShowAddForm(false);
		}
	}

	const moodToneClass =
		mood === "Full Panic!!"
			? "text-[var(--dp-danger)] border-[var(--dp-danger)] bg-[var(--dp-danger-soft)]"
			: mood === "Sweating"
				? "text-[var(--dp-warn)] border-[var(--dp-warn)] bg-[var(--dp-panel)]"
				: "text-[var(--dp-ok)] border-[var(--dp-ok)] bg-[var(--dp-ok-soft)]";

	return (
		<section aria-labelledby="wall-of-shame-heading" className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dp-chassis-edge)] pb-2">
				<div>
					<h2
						id="wall-of-shame-heading"
						className="font-mono text-sm font-bold uppercase tracking-wider text-[var(--dp-accent)]"
					>
						Wall of Shame
					</h2>
					<p className="font-mono text-[11px] text-[var(--dp-muted)]">
						{items.length} upcoming
						{overdueCount > 0 ? (
							<span className="ml-1.5 font-bold text-[var(--dp-danger)]">
								({overdueCount} overdue)
							</span>
						) : null}
					</p>
				</div>

				<button
					type="button"
					aria-expanded={showAddForm}
					onClick={() => setShowAddForm((open) => !open)}
					className="duepod-btn-primary duepod-focus rounded px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider"
				>
					{showAddForm ? "Close form" : "+ Add deadline"}
				</button>
			</div>

			<div className="rounded-lg border border-[var(--dp-chassis-edge)] bg-[var(--dp-panel)] p-3 space-y-2">
				<div className="flex items-center justify-between gap-2 font-mono text-xs">
					<span className="uppercase tracking-wider text-[var(--dp-muted)]">
						Mood Engine
					</span>
					<span
						className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase ${moodToneClass}`}
					>
						{mood} &middot; {stressPct}%
					</span>
				</div>
				<progress
					className="duepod-battery"
					data-mood={mood}
					max={100}
					value={stressPct}
					aria-label={`Stress level ${stressPct} percent, mood ${mood}`}
				/>
			</div>

			{showAddForm ? (
				<form
					onSubmit={handleSubmit}
					aria-labelledby="new-deadline-heading"
					className="rounded-lg border border-[var(--dp-accent)]/60 bg-[var(--dp-panel)] p-3 space-y-3"
				>
					<h3
						id="new-deadline-heading"
						className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--dp-accent)]"
					>
						Add manual deadline
					</h3>
					{formError ? (
						<p
							role="alert"
							className="rounded border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2.5 py-1.5 font-mono text-xs text-[var(--dp-danger)]"
						>
							{formError}
						</p>
					) : null}

					<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
						<div className="space-y-1 sm:col-span-2">
							<label
								htmlFor="deadline-title"
								className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
							>
								Title
							</label>
							<input
								id="deadline-title"
								name="title"
								type="text"
								required
								maxLength={200}
								value={title}
								onChange={(event) => setTitle(event.target.value)}
								placeholder="Organic Chemistry Midterm"
								className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
							/>
						</div>

						<div className="space-y-1">
							<label
								htmlFor="deadline-course"
								className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
							>
								Course
							</label>
							<select
								id="deadline-course"
								name="courseId"
								required={courses.length > 0}
								value={courseId}
								onChange={(event) => setCourseId(event.target.value)}
								className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
							>
								{courses.length === 0 ? (
									<option value="">No courses</option>
								) : (
									courses.map((course) => (
										<option key={course.id} value={course.id}>
											{course.code}
										</option>
									))
								)}
							</select>
						</div>

						<div className="space-y-1">
							<label
								htmlFor="deadline-type"
								className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
							>
								Type
							</label>
							<select
								id="deadline-type"
								name="type"
								value={type}
								onChange={(event) =>
									setType(event.target.value as DeadlineType)
								}
								className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
							>
								{DEADLINE_TYPES.map((option) => (
									<option key={option} value={option}>
										{option}
									</option>
								))}
							</select>
						</div>

						<div className="space-y-1">
							<label
								htmlFor="deadline-due-at"
								className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
							>
								Due date
							</label>
							<input
								id="deadline-due-at"
								name="dueAt"
								type="datetime-local"
								required
								value={dueAtLocal}
								onChange={(event) => setDueAtLocal(event.target.value)}
								className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
							/>
						</div>

						<div className="space-y-1">
							<label
								htmlFor="deadline-weight"
								className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
							>
								Weight (%)
							</label>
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
								className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
							/>
						</div>
					</div>

					<button
						type="submit"
						disabled={submitting || courses.length === 0}
						className="duepod-btn-primary duepod-focus rounded px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50"
					>
						{submitting ? "Saving..." : "Create deadline"}
					</button>
				</form>
			) : null}

			<div className="flex flex-wrap items-center gap-2">
				<label
					htmlFor="shame-course-filter"
					className="font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
				>
					Filter:
				</label>
				<select
					id="shame-course-filter"
					value={courseFilter}
					onChange={(event) => onCourseFilterChange(event.target.value)}
					className="duepod-input rounded px-2 py-1 font-mono text-xs"
				>
					<option value={ALL_COURSES_FILTER}>All courses</option>
					{courses.map((course) => (
						<option key={course.id} value={course.id}>
							{course.code}
						</option>
					))}
				</select>
			</div>

			{loading ? (
				<p className="font-mono text-xs text-[var(--dp-muted)]">
					Loading deadlines...
				</p>
			) : items.length === 0 ? (
				<div className="rounded-lg border border-dashed border-[var(--dp-chassis-edge)] p-5 text-center font-mono">
					<p className="text-xs font-bold text-[var(--dp-ok)]">
						ALL CLEAR {"//"} ZERO UPCOMING TRAUMA
					</p>
					<p className="mt-1 text-[11px] text-[var(--dp-muted)]">
						Add a deadline manually or import a syllabus PDF.
					</p>
				</div>
			) : (
				<ul className="space-y-2" aria-label="Upcoming and overdue deadlines">
					{items.map((deadline, index) => {
						const isBusy = busyDeadlineId === deadline.id;
						const isSelected = selectedDeadlineId === deadline.id;
						const trackNum = String(index + 1).padStart(2, "0");

						return (
							<li
								key={deadline.id}
								ref={(element) => registerItemRef(deadline.id, element)}
								aria-current={isSelected ? "true" : undefined}
								className={`rounded-lg border p-3 transition ${
									isSelected
										? "border-[var(--dp-accent)] bg-[var(--dp-accent-soft)]"
										: deadline.isOverdue
											? "border-[var(--dp-danger)]/70 bg-[var(--dp-danger-soft)]"
											: "border-[var(--dp-chassis-edge)] bg-[var(--dp-panel)]"
								}`}
							>
								<div className="flex flex-wrap items-start justify-between gap-2">
									<button
										type="button"
										onClick={() => onSelectDeadline(deadline.id)}
										className="duepod-focus min-w-0 flex-1 text-left"
									>
										<div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider">
											<span className="text-[var(--dp-accent)] font-bold">
												{trackNum}
											</span>
											<span className="rounded border border-[var(--dp-chassis-edge)] bg-[var(--dp-lcd-bg)] px-1.5 py-0.5 text-[var(--dp-ink)]">
												{deadline.courseCode}
											</span>
											<span className="rounded border border-[var(--dp-chassis-edge)] px-1.5 py-0.5 text-[var(--dp-muted)]">
												{deadline.type}
											</span>
											<span className="rounded border border-[var(--dp-accent-2)]/60 px-1.5 py-0.5 font-bold text-[var(--dp-accent-2)]">
												{formatWeight(deadline.weightPct)}
											</span>
											{deadline.isOverdue ? (
												<span className="rounded border border-[var(--dp-danger)] bg-[var(--dp-danger)] px-1.5 py-0.5 font-bold text-black">
													OVERDUE
												</span>
											) : null}
										</div>
										<p className="mt-1.5 font-mono text-sm font-bold text-[var(--dp-ink)] break-words">
											{deadline.title}
										</p>
										<p className="mt-0.5 font-mono text-[11px] text-[var(--dp-muted)]">
											Due{" "}
											<time dateTime={deadline.dueAt}>
												{new Date(deadline.dueAt).toLocaleString()}
											</time>{" "}
											<span
												className={
													deadline.isOverdue
														? "font-bold text-[var(--dp-danger)]"
														: "text-[var(--dp-accent-2)]"
												}
											>
												({formatRelativeDue(deadline.dueAt)})
											</span>
										</p>
									</button>

									<div className="flex shrink-0 gap-1.5">
										<button
											type="button"
											disabled={isBusy}
											onClick={() => void onToggleStatus(deadline)}
											aria-label={`Mark ${deadline.title} survived`}
											className="duepod-focus rounded border border-[var(--dp-ok)]/70 bg-[var(--dp-ok-soft)] px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--dp-ok)] hover:border-[var(--dp-ok)] disabled:opacity-50"
										>
											Survive
										</button>
										<button
											type="button"
											disabled={isBusy}
											onClick={() => void onDeleteDeadline(deadline.id)}
											aria-label={`Delete ${deadline.title}`}
											className="duepod-focus rounded border border-[var(--dp-danger)]/60 bg-[var(--dp-danger-soft)] px-2 py-1 font-mono text-[11px] uppercase tracking-wider text-[var(--dp-danger)] hover:border-[var(--dp-danger)] disabled:opacity-50"
										>
											Del
										</button>
									</div>
								</div>
							</li>
						);
					})}
				</ul>
			)}
		</section>
	);
}
