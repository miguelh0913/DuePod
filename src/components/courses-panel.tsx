"use client";

import { type FormEvent, useState } from "react";
import type { CourseDTO, DeadlineDTO } from "@/lib/deadlines/validation";
import { computeCourseWeights } from "@/lib/deadlines/weights";
import { FolderIcon } from "./retro-icons";
import type { CourseMutationPayload } from "./use-duepod-data";

interface CoursesPanelProps {
	courses: CourseDTO[];
	deadlines: DeadlineDTO[];
	loading: boolean;
	creating: boolean;
	busyCourseId: string | null;
	onCreateCourse: (payload: CourseMutationPayload) => Promise<boolean>;
	onUpdateCourse: (
		courseId: string,
		payload: Partial<CourseMutationPayload>,
	) => Promise<boolean>;
	onDeleteCourse: (courseId: string) => Promise<boolean>;
}

export function CoursesPanel({
	courses,
	deadlines,
	loading,
	creating,
	busyCourseId,
	onCreateCourse,
	onUpdateCourse,
	onDeleteCourse,
}: CoursesPanelProps) {
	const [code, setCode] = useState("");
	const [professor, setProfessor] = useState("");
	const [term, setTerm] = useState("");
	const [localError, setLocalError] = useState<string | null>(null);

	const [editingId, setEditingId] = useState<string | null>(null);
	const [editCode, setEditCode] = useState("");
	const [editProfessor, setEditProfessor] = useState("");
	const [editTerm, setEditTerm] = useState("");

	async function handleCreate(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setLocalError(null);
		const trimmedCode = code.trim();
		if (!trimmedCode) {
			setLocalError("Course code is required.");
			return;
		}
		const ok = await onCreateCourse({
			code: trimmedCode,
			professor: professor.trim() || null,
			term: term.trim() || null,
		});
		if (ok) {
			setCode("");
			setProfessor("");
			setTerm("");
		}
	}

	function startEdit(course: CourseDTO) {
		setLocalError(null);
		setEditingId(course.id);
		setEditCode(course.code);
		setEditProfessor(course.professor ?? "");
		setEditTerm(course.term ?? "");
	}

	function cancelEdit() {
		setEditingId(null);
		setLocalError(null);
	}

	async function handleSaveEdit(
		event: FormEvent<HTMLFormElement>,
		courseId: string,
	) {
		event.preventDefault();
		setLocalError(null);
		const trimmedCode = editCode.trim();
		if (!trimmedCode) {
			setLocalError("Course code is required.");
			return;
		}
		const ok = await onUpdateCourse(courseId, {
			code: trimmedCode,
			professor: editProfessor.trim() || null,
			term: editTerm.trim() || null,
		});
		if (ok) {
			setEditingId(null);
		}
	}

	return (
		<section aria-labelledby="courses-heading" className="space-y-3">
			<div className="myspace-banner flex flex-wrap items-center justify-between gap-2 pb-1.5">
				<div className="flex items-center gap-2">
					<FolderIcon className="h-4 w-4" />
					<div>
						<h2
							id="courses-heading"
							className="font-mono text-sm font-bold uppercase tracking-wider text-[var(--dp-accent)]"
						>
							Courses Manager
						</h2>
						<p className="font-mono text-[10px] text-[var(--dp-muted)]">
							Synced live with deadline entry &amp; syllabus import.
						</p>
					</div>
				</div>
				<span className="win-status-pane px-2 py-0.5 font-mono text-[10px] tabular-nums text-[var(--dp-ink)]">
					{courses.length} {courses.length === 1 ? "folder" : "folders"}
				</span>
			</div>

			{localError ? (
				<p
					role="alert"
					className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2.5 py-1.5 font-mono text-xs text-[var(--dp-danger)]"
				>
					{localError}
				</p>
			) : null}

			<form onSubmit={handleCreate} className="win-raised p-2.5 space-y-2.5">
				<p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-ink)]">
					+ New Course Folder
				</p>
				<div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
					<div className="space-y-1">
						<label
							htmlFor="course-code"
							className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
						>
							Code *
						</label>
						<input
							id="course-code"
							name="code"
							type="text"
							required
							maxLength={40}
							value={code}
							onChange={(event) => setCode(event.target.value)}
							placeholder="ORGO 201"
							className="duepod-input w-full px-2 py-1 font-mono text-xs"
						/>
					</div>
					<div className="space-y-1">
						<label
							htmlFor="course-professor"
							className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
						>
							Professor
						</label>
						<input
							id="course-professor"
							name="professor"
							type="text"
							maxLength={120}
							value={professor}
							onChange={(event) => setProfessor(event.target.value)}
							placeholder="Dr. Skeleton"
							className="duepod-input w-full px-2 py-1 font-mono text-xs"
						/>
					</div>
					<div className="space-y-1">
						<label
							htmlFor="course-term"
							className="block font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
						>
							Term
						</label>
						<input
							id="course-term"
							name="term"
							type="text"
							maxLength={60}
							value={term}
							onChange={(event) => setTerm(event.target.value)}
							placeholder="Fall 2026"
							className="duepod-input w-full px-2 py-1 font-mono text-xs"
						/>
					</div>
				</div>
				<button
					type="submit"
					disabled={creating}
					className="win-btn-accent duepod-focus px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50"
				>
					{creating ? "Adding..." : "Add course"}
				</button>
			</form>

			<div className="win-sunken">
				<div
					aria-hidden="true"
					className="hidden items-center font-mono text-[10px] font-bold uppercase sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6.5rem_7rem]"
				>
					<span className="win-col-hdr px-2 py-1">Folder / Code</span>
					<span className="win-col-hdr px-2 py-1">Professor</span>
					<span className="win-col-hdr px-2 py-1">Term</span>
					<span className="win-col-hdr px-2 py-1 text-center">Actions</span>
				</div>

				{loading ? (
					<p className="p-4 font-mono text-xs text-[var(--dp-muted)]">
						Loading courses...
					</p>
				) : courses.length === 0 ? (
					<p className="p-5 text-center font-mono text-xs text-[var(--dp-muted)]">
						No courses yet. Add your first class above.
					</p>
				) : (
					<ul>
						{courses.map((course, idx) => {
							const isBusy = busyCourseId === course.id;
							const isEditing = editingId === course.id;
							const rowBg =
								idx % 2 === 1
									? "bg-[var(--dp-row-alt)]"
									: "bg-[var(--dp-panel)]";

							return (
								<li
									key={course.id}
									className={`border-b border-[var(--dp-chassis-edge)]/40 font-mono text-xs ${rowBg}`}
								>
									{isEditing ? (
										<form
											onSubmit={(event) =>
												void handleSaveEdit(event, course.id)
											}
											className="p-2.5 space-y-2"
										>
											<div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
												<input
													aria-label={`Edit course code for ${course.code}`}
													type="text"
													required
													maxLength={40}
													value={editCode}
													onChange={(event) => setEditCode(event.target.value)}
													className="duepod-input w-full px-2 py-1 font-mono text-xs"
												/>
												<input
													aria-label={`Edit professor for ${course.code}`}
													type="text"
													maxLength={120}
													value={editProfessor}
													onChange={(event) =>
														setEditProfessor(event.target.value)
													}
													placeholder="Professor (optional)"
													className="duepod-input w-full px-2 py-1 font-mono text-xs"
												/>
												<input
													aria-label={`Edit term for ${course.code}`}
													type="text"
													maxLength={60}
													value={editTerm}
													onChange={(event) => setEditTerm(event.target.value)}
													placeholder="Term (optional)"
													className="duepod-input w-full px-2 py-1 font-mono text-xs"
												/>
											</div>
											<div className="flex flex-wrap gap-1.5">
												<button
													type="submit"
													disabled={isBusy}
													className="win-btn-accent duepod-focus px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider disabled:opacity-50"
												>
													{isBusy ? "Saving..." : "Save"}
												</button>
												<button
													type="button"
													disabled={isBusy}
													onClick={cancelEdit}
													className="win-btn duepod-focus px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider disabled:opacity-50"
												>
													Cancel
												</button>
											</div>
										</form>
									) : (
										<div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 p-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6.5rem_7rem] sm:gap-0 sm:p-0">
											<div className="flex min-w-0 items-center gap-1.5 sm:px-2 sm:py-2">
												<FolderIcon className="h-3.5 w-3.5 shrink-0" />
												<span className="truncate font-bold text-[var(--dp-ink)]">
													{course.code}
												</span>
											</div>
											<div className="flex shrink-0 items-center justify-center gap-1 sm:order-4 sm:px-1.5 sm:py-1">
												<button
													type="button"
													disabled={isBusy}
													onClick={() => startEdit(course)}
													aria-label={`Edit ${course.code}`}
													className="win-btn duepod-focus px-2 py-0.5 font-mono text-[10px] font-bold uppercase disabled:opacity-50"
												>
													Edit
												</button>
												<button
													type="button"
													disabled={isBusy}
													onClick={() => void onDeleteCourse(course.id)}
													aria-label={`Delete ${course.code}`}
													className="win-btn-danger duepod-focus px-2 py-0.5 font-mono text-[10px] font-bold uppercase disabled:opacity-50"
												>
													Delete
												</button>
											</div>
											<span className="col-span-2 truncate text-[10px] text-[var(--dp-muted)] sm:order-2 sm:col-span-1 sm:px-2 sm:py-2 sm:text-[11px]">
												{course.professor ?? "No professor"}
											</span>
											<span className="col-span-2 truncate text-[10px] text-[var(--dp-muted)] sm:order-3 sm:col-span-1 sm:px-2 sm:py-2 sm:text-[11px]">
												{course.term ?? "No term"}
											</span>
											{(() => {
												const w = computeCourseWeights(course.id, deadlines);
												const scale = Math.max(100, w.totalPct);
												const survivedW = (w.survivedPct / scale) * 100;
												const upcomingW = (w.upcomingPct / scale) * 100;
												return (
													<div className="col-span-2 pt-1.5 sm:order-5 sm:col-span-4 sm:border-t sm:border-[var(--dp-chassis-edge)]/25 sm:px-2 sm:py-1.5">
														<div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[9px] tabular-nums">
															<span className="text-[var(--dp-muted)]">
																<span className="font-bold text-[var(--dp-ok)]">
																	{w.survivedPct}% survived
																</span>
																{" · "}
																<span className="font-bold text-[var(--dp-accent)]">
																	{w.upcomingPct}% upcoming
																</span>
																{w.state === "under"
																	? ` · ${w.remainingPct}% unmapped`
																	: null}
															</span>
															<span
																className={
																	w.state === "over"
																		? "font-bold text-[var(--dp-danger)]"
																		: w.state === "exact"
																			? "font-bold text-[var(--dp-ok)]"
																			: "text-[var(--dp-muted)]"
																}
															>
																{w.state === "over"
																	? `${w.totalPct}% — over 100%!`
																	: w.state === "exact"
																		? "100% mapped"
																		: `${w.totalPct}% / 100%`}
															</span>
														</div>
														<div
															role="progressbar"
															aria-label={`${course.code} syllabus weight: ${w.totalPct}% mapped`}
															aria-valuemin={0}
															aria-valuemax={100}
															aria-valuenow={Math.min(100, w.totalPct)}
															className={`flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--dp-glass-sunken)] ${
																w.state === "over"
																	? "border border-[var(--dp-danger)]"
																	: "border border-[var(--dp-chassis-edge)]/50"
															}`}
														>
															{survivedW > 0 ? (
																<span
																	style={{ width: `${survivedW}%` }}
																	className="h-full bg-[var(--dp-ok)]"
																/>
															) : null}
															{upcomingW > 0 ? (
																<span
																	style={{ width: `${upcomingW}%` }}
																	className="h-full bg-[var(--dp-accent)]"
																/>
															) : null}
														</div>
													</div>
												);
											})()}
										</div>
									)}
								</li>
							);
						})}
					</ul>
				)}
			</div>

			<p className="font-mono text-[10px] text-[var(--dp-muted)]">
				Note: A course cannot be deleted while it has deadlines or if it is your
				only course.
			</p>
		</section>
	);
}
