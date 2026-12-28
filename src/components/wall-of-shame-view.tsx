"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import type {
	CourseDTO,
	DeadlineDTO,
	DeadlineType,
	UpdateDeadlineInput,
} from "@/lib/deadlines/validation";
import type { MoodLabel } from "@/lib/mood/engine";
import {
	ALL_COURSES_FILTER,
	formatRelativeDue,
	formatWeight,
	type ShameDeadlineItem,
} from "@/lib/ui/duepod-view";
import { AlertIcon } from "./retro-icons";
import type { CreateDeadlinePayload } from "./use-duepod-data";

const DEADLINE_TYPES: DeadlineType[] = ["exam", "lab", "project", "quiz"];

function toLocalDatetimeInput(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return "";
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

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
	editingDeadlineId: string | null;
	onEditingDeadlineChange: (id: string | null) => void;
	onSelectDeadline: (id: string) => void;
	onCreateDeadline: (payload: CreateDeadlinePayload) => Promise<boolean>;
	onUpdateDeadline: (
		deadlineId: string,
		payload: UpdateDeadlineInput,
	) => Promise<boolean>;
	onToggleStatus: (deadline: DeadlineDTO) => Promise<boolean>;
	onDeleteDeadline: (deadlineId: string) => Promise<boolean>;
	registerItemRef: (id: string, element: HTMLElement | null) => void;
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
	editingDeadlineId,
	onEditingDeadlineChange,
	onSelectDeadline,
	onCreateDeadline,
	onUpdateDeadline,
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

	const [editTitle, setEditTitle] = useState("");
	const [editCourseId, setEditCourseId] = useState("");
	const [editType, setEditType] = useState<DeadlineType>("exam");
	const [editDueLocal, setEditDueLocal] = useState("");
	const [editWeight, setEditWeight] = useState("10");
	const [editError, setEditError] = useState<string | null>(null);
	const initializedEditIdRef = useRef<string | null>(null);
	const editTitleInputRef = useRef<HTMLInputElement | null>(null);

	useEffect(() => {
		if (!editingDeadlineId) {
			initializedEditIdRef.current = null;
			setEditError(null);
			return;
		}
		const target = items.find((item) => item.id === editingDeadlineId);
		if (!target) {
			initializedEditIdRef.current = null;
			onEditingDeadlineChange(null);
			return;
		}
		if (initializedEditIdRef.current === editingDeadlineId) {
			return;
		}
		initializedEditIdRef.current = editingDeadlineId;
		setEditTitle(target.title);
		setEditCourseId(target.courseId);
		setEditType(target.type);
		setEditDueLocal(toLocalDatetimeInput(target.dueAt));
		setEditWeight(String(target.weightPct));
		setEditError(null);
		queueMicrotask(() => editTitleInputRef.current?.focus());
	}, [editingDeadlineId, items, onEditingDeadlineChange]);

	async function handleSaveEdit(
		event: FormEvent<HTMLFormElement>,
		deadlineId: string,
	) {
		event.preventDefault();
		if (busyDeadlineId === deadlineId) return;
		setEditError(null);
		const trimmedTitle = editTitle.trim();
		if (!trimmedTitle) {
			setEditError("Title is required.");
			return;
		}
		const parsedDate = new Date(editDueLocal);
		if (!editDueLocal || Number.isNaN(parsedDate.getTime())) {
			setEditError("Please enter a valid due date and time.");
			return;
		}
		if (editWeight.trim() === "") {
			setEditError("Weight must be between 0 and 100.");
			return;
		}
		const parsedWeight = Number(editWeight);
		if (
			!Number.isFinite(parsedWeight) ||
			parsedWeight < 0 ||
			parsedWeight > 100
		) {
			setEditError("Weight must be between 0 and 100.");
			return;
		}
		const original = items.find((item) => item.id === deadlineId);
		const payload: UpdateDeadlineInput = {};
		if (!original || trimmedTitle !== original.title) {
			payload.title = trimmedTitle;
		}
		if (!original || editType !== original.type) {
			payload.type = editType;
		}
		if (!original || parsedWeight !== original.weightPct) {
			payload.weightPct = parsedWeight;
		}
		if (!original || editDueLocal !== toLocalDatetimeInput(original.dueAt)) {
			payload.dueAt = parsedDate.toISOString();
		}
		if (editCourseId && (!original || editCourseId !== original.courseId)) {
			payload.courseId = editCourseId;
		}
		if (Object.keys(payload).length === 0) {
			onEditingDeadlineChange(null);
			return;
		}
		const ok = await onUpdateDeadline(deadlineId, payload);
		if (ok && initializedEditIdRef.current === deadlineId) {
			onEditingDeadlineChange(null);
		}
	}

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
		<section aria-labelledby="wall-of-shame-heading" className="space-y-3">
			<div className="myspace-banner flex flex-wrap items-center justify-between gap-2 pb-1.5">
				<div className="flex items-center gap-2">
					<AlertIcon className="h-4 w-4" />
					<div>
						<h2
							id="wall-of-shame-heading"
							className="font-mono text-sm font-bold uppercase tracking-wider text-[var(--dp-accent)]"
						>
							Wall of Shame
						</h2>
						<p className="font-mono text-[10px] text-[var(--dp-muted)]">
							{items.length} upcoming
							{overdueCount > 0 ? (
								<span className="ml-1.5 font-bold text-[var(--dp-danger)]">
									({overdueCount} overdue)
								</span>
							) : null}
						</p>
					</div>
				</div>

				<button
					type="button"
					aria-expanded={showAddForm}
					onClick={() => setShowAddForm((open) => !open)}
					className="win-btn-accent duepod-focus px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider"
				>
					{showAddForm ? "Close form" : "+ Add deadline"}
				</button>
			</div>

			{/* WinRAR Mood Engine Gauge */}
			<div className="win-raised p-2 space-y-1.5">
				<div className="flex items-center justify-between gap-2 font-mono text-[11px]">
					<span className="uppercase tracking-wider text-[var(--dp-muted)]">
						Mood Engine
					</span>
					<span
						className={`border px-1.5 py-0.5 text-[10px] font-bold uppercase tabular-nums ${moodToneClass}`}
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
					className="win-raised p-3 space-y-2.5"
				>
					<h3
						id="new-deadline-heading"
						className="myspace-banner pb-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--dp-accent)]"
					>
						+ Add manual deadline
					</h3>
					{formError ? (
						<p
							role="alert"
							className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2 py-1.5 font-mono text-xs text-[var(--dp-danger)]"
						>
							{formError}
						</p>
					) : null}

					<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
								className="duepod-input w-full px-2 py-1 font-mono text-xs"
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
								className="duepod-input w-full px-2 py-1 font-mono text-xs"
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
								className="duepod-input w-full px-2 py-1 font-mono text-xs"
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
								className="duepod-input w-full px-2 py-1 font-mono text-xs"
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
								className="duepod-input w-full px-2 py-1 font-mono text-xs"
							/>
						</div>
					</div>

					<button
						type="submit"
						disabled={submitting || courses.length === 0}
						className="win-btn-accent duepod-focus px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50"
					>
						{submitting ? "Saving..." : "Create deadline"}
					</button>
				</form>
			) : null}

			{/* Filter Bar */}
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex items-center gap-1.5">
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
						className="duepod-input px-2 py-1 font-mono text-xs"
					>
						<option value={ALL_COURSES_FILTER}>All courses</option>
						{courses.map((course) => (
							<option key={course.id} value={course.id}>
								{course.code}
							</option>
						))}
					</select>
				</div>
				<span className="hidden font-mono text-[10px] text-[var(--dp-muted)] md:inline">
					j/k move &middot; e edit &middot; Enter survive
				</span>
			</div>

			{/* WinRAR Archive Directory View */}
			<div className="win-sunken">
				{/* Desktop Column Headers */}
				<div
					aria-hidden="true"
					className="hidden items-center font-mono text-[10px] font-bold uppercase md:grid md:grid-cols-[2.2rem_5.5rem_minmax(0,1fr)_4rem_4rem_8rem_9.75rem]"
				>
					<span className="win-col-hdr px-1.5 py-1 text-center">#</span>
					<span className="win-col-hdr px-2 py-1">Course</span>
					<span className="win-col-hdr px-2 py-1">Assignment</span>
					<span className="win-col-hdr px-2 py-1">Type</span>
					<span className="win-col-hdr px-2 py-1 text-right">Wt.</span>
					<span className="win-col-hdr px-2 py-1">Due</span>
					<span className="win-col-hdr px-2 py-1 text-center">Actions</span>
				</div>

				{loading ? (
					<p className="p-4 font-mono text-xs text-[var(--dp-muted)]">
						Reading archive entries...
					</p>
				) : items.length === 0 ? (
					<div className="p-6 text-center font-mono">
						<p className="text-xs font-bold text-[var(--dp-ok)]">
							ALL CLEAR {"//"} ZERO UPCOMING TRAUMA
						</p>
						<p className="mt-1 text-[11px] text-[var(--dp-muted)]">
							Click <strong>+ Add deadline</strong> or import a syllabus PDF.
						</p>
					</div>
				) : (
					<ul aria-label="Upcoming and overdue deadlines">
						{items.map((deadline, index) => {
							const isBusy = busyDeadlineId === deadline.id;
							const isSelected = selectedDeadlineId === deadline.id;
							const isEditing = editingDeadlineId === deadline.id;
							const trackNum = String(index + 1).padStart(2, "0");

							if (isEditing) {
								return (
									<li
										key={deadline.id}
										ref={(element) => registerItemRef(deadline.id, element)}
										className="border-b border-[var(--dp-accent)] bg-[var(--dp-panel)] p-2.5 font-mono text-xs"
									>
										<form
											onSubmit={(event) =>
												void handleSaveEdit(event, deadline.id)
											}
											onKeyDown={(event) => {
												if (event.key === "Escape" && !isBusy) {
													event.preventDefault();
													onEditingDeadlineChange(null);
												}
											}}
											aria-label={`Edit ${deadline.title}`}
											className="space-y-2"
										>
											{editError ? (
												<p
													role="alert"
													className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2 py-1 text-[11px] text-[var(--dp-danger)]"
												>
													{editError}
												</p>
											) : null}
											<fieldset disabled={isBusy} className="min-w-0 space-y-2">
												<div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_9rem]">
													<label className="space-y-0.5">
														<span className="block text-[9px] uppercase text-[var(--dp-muted)]">
															Title
														</span>
														<input
															ref={editTitleInputRef}
															type="text"
															required
															maxLength={200}
															value={editTitle}
															onChange={(event) =>
																setEditTitle(event.target.value)
															}
															className="duepod-input w-full px-2 py-1 text-xs"
														/>
													</label>
													<label className="space-y-0.5">
														<span className="block text-[9px] uppercase text-[var(--dp-muted)]">
															Course
														</span>
														<select
															value={editCourseId}
															onChange={(event) =>
																setEditCourseId(event.target.value)
															}
															className="duepod-input w-full px-2 py-1 text-xs"
														>
															{courses.map((course) => (
																<option key={course.id} value={course.id}>
																	{course.code}
																</option>
															))}
														</select>
													</label>
												</div>
												<div className="grid grid-cols-2 gap-2 lg:grid-cols-[7.5rem_5.5rem_minmax(13rem,1fr)_auto] lg:items-end">
													<label className="space-y-0.5">
														<span className="block text-[9px] uppercase text-[var(--dp-muted)]">
															Type
														</span>
														<select
															value={editType}
															onChange={(event) =>
																setEditType(event.target.value as DeadlineType)
															}
															className="duepod-input w-full px-2 py-1 text-xs uppercase"
														>
															{DEADLINE_TYPES.map((itemType) => (
																<option key={itemType} value={itemType}>
																	{itemType}
																</option>
															))}
														</select>
													</label>
													<label className="space-y-0.5">
														<span className="block text-[9px] uppercase text-[var(--dp-muted)]">
															Wt %
														</span>
														<input
															type="number"
															min={0}
															max={100}
															step="any"
															required
															value={editWeight}
															onChange={(event) =>
																setEditWeight(event.target.value)
															}
															className="duepod-input w-full px-2 py-1 text-xs tabular-nums"
														/>
													</label>
													<label className="col-span-2 space-y-0.5 lg:col-span-1">
														<span className="block text-[9px] uppercase text-[var(--dp-muted)]">
															Due
														</span>
														<input
															type="datetime-local"
															required
															value={editDueLocal}
															onChange={(event) =>
																setEditDueLocal(event.target.value)
															}
															className="duepod-input w-full px-2 py-1 text-xs"
														/>
													</label>
													<div className="col-span-2 flex items-center justify-end gap-1.5 lg:col-span-1">
														<button
															type="button"
															onClick={() => onEditingDeadlineChange(null)}
															className="win-btn duepod-focus px-2.5 py-1 text-[10px] font-bold uppercase disabled:opacity-50"
														>
															Cancel
														</button>
														<button
															type="submit"
															className="win-btn-accent duepod-focus px-2.5 py-1 text-[10px] font-bold uppercase disabled:opacity-50"
														>
															{isBusy ? "Saving..." : "Save"}
														</button>
													</div>
												</div>
											</fieldset>
										</form>
									</li>
								);
							}

							const rowClass = isSelected
								? "duepod-archive-row-selected"
								: deadline.isOverdue
									? "bg-[var(--dp-danger-soft)] hover:bg-[var(--dp-row-hover)]"
									: index % 2 === 1
										? "bg-[var(--dp-row-alt)] hover:bg-[var(--dp-row-hover)]"
										: "bg-[var(--dp-panel)] hover:bg-[var(--dp-row-hover)]";

							return (
								<li
									key={deadline.id}
									ref={(element) => registerItemRef(deadline.id, element)}
									aria-current={isSelected ? "true" : undefined}
									className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-b border-[var(--dp-chassis-edge)]/40 p-2 font-mono text-xs transition md:grid-cols-[2.2rem_5.5rem_minmax(0,1fr)_4rem_4rem_8rem_9.75rem] md:gap-0 md:p-0 ${rowClass}`}
								>
									{/* Track # */}
									<span className="hidden px-1.5 py-2 text-center text-[10px] font-bold tabular-nums md:block">
										{trackNum}
									</span>

									{/* Course (desktop column) */}
									<span className="hidden truncate px-2 py-2 text-[10px] font-bold uppercase md:block">
										{deadline.courseCode}
									</span>

									{/* Title + compact mobile metadata */}
									<button
										type="button"
										onClick={() => onSelectDeadline(deadline.id)}
										className="duepod-focus min-w-0 text-left md:px-2 md:py-2"
									>
										<div className="mb-1 flex flex-wrap items-center gap-1 text-[9px] uppercase tracking-wider md:hidden">
											<span className="font-bold tabular-nums">{trackNum}</span>
											<span className="border border-current/40 px-1 py-0.5 font-bold">
												{deadline.courseCode}
											</span>
											<span className="border border-current/30 px-1 py-0.5">
												{deadline.type}
											</span>
											<span className="border border-current/40 px-1 py-0.5 font-bold tabular-nums">
												{formatWeight(deadline.weightPct)}
											</span>
										</div>
										<span className="block break-words font-bold md:truncate">
											{deadline.title}
										</span>
										{deadline.isOverdue ? (
											<span
												className={`text-[9px] font-bold uppercase ${
													isSelected ? "underline" : "text-[var(--dp-danger)]"
												}`}
											>
												OVERDUE
											</span>
										) : null}
										<span className="mt-0.5 block text-[10px] opacity-85 md:hidden">
											<time dateTime={deadline.dueAt}>
												{new Date(deadline.dueAt).toLocaleString()}
											</time>{" "}
											({formatRelativeDue(deadline.dueAt)})
										</span>
									</button>

									{/* Type (desktop column) */}
									<span className="hidden px-2 py-2 text-[10px] uppercase opacity-80 md:block">
										{deadline.type}
									</span>

									{/* Weight (desktop column) */}
									<span className="hidden px-2 py-2 text-right text-[11px] font-bold tabular-nums md:block">
										{formatWeight(deadline.weightPct)}
									</span>

									{/* Due (desktop column) */}
									<div className="hidden px-2 py-1.5 text-[10px] leading-tight md:block">
										<time dateTime={deadline.dueAt} className="block truncate">
											{new Date(deadline.dueAt).toLocaleDateString()}
										</time>
										<span
											className={
												isSelected
													? "font-bold"
													: deadline.isOverdue
														? "font-bold text-[var(--dp-danger)]"
														: "text-[var(--dp-accent-2)]"
											}
										>
											{formatRelativeDue(deadline.dueAt)}
										</span>
									</div>

									{/* Actions (single DOM copy!) */}
									<div className="flex shrink-0 items-center justify-center gap-1 self-start md:self-center md:px-1.5 md:py-1">
										<button
											type="button"
											disabled={isBusy}
											onClick={() => {
												onSelectDeadline(deadline.id);
												onEditingDeadlineChange(deadline.id);
											}}
											aria-label={`Edit ${deadline.title}`}
											className="win-btn duepod-focus px-1.5 py-0.5 text-[10px] font-bold uppercase disabled:opacity-50"
										>
											Edit
										</button>
										<button
											type="button"
											disabled={isBusy}
											onClick={() => void onToggleStatus(deadline)}
											aria-label={`Mark ${deadline.title} survived`}
											className="win-btn-ok duepod-focus px-1.5 py-0.5 text-[10px] font-bold uppercase disabled:opacity-50"
										>
											Survive
										</button>
										<button
											type="button"
											disabled={isBusy}
											onClick={() => void onDeleteDeadline(deadline.id)}
											aria-label={`Delete ${deadline.title}`}
											className="win-btn-danger duepod-focus px-1.5 py-0.5 text-[10px] font-bold uppercase disabled:opacity-50"
										>
											Del
										</button>
									</div>
								</li>
							);
						})}
					</ul>
				)}
			</div>
		</section>
	);
}
