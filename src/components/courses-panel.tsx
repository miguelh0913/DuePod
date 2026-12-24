"use client";

import { type FormEvent, useState } from "react";
import type { CourseDTO } from "@/lib/deadlines/validation";
import type { CourseMutationPayload } from "./use-duepod-data";

interface CoursesPanelProps {
	courses: CourseDTO[];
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
		<section aria-labelledby="courses-heading" className="space-y-4">
			<div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--dp-chassis-edge)] pb-2">
				<div>
					<h2
						id="courses-heading"
						className="font-mono text-sm font-bold uppercase tracking-wider text-[var(--dp-accent)]"
					>
						Courses Manager
					</h2>
					<p className="font-mono text-[11px] text-[var(--dp-muted)]">
						Synced live with deadline entry &amp; syllabus import.
					</p>
				</div>
				<span className="rounded border border-[var(--dp-chassis-edge)] bg-[var(--dp-panel)] px-2 py-0.5 font-mono text-[11px] text-[var(--dp-ink)]">
					{courses.length} {courses.length === 1 ? "course" : "courses"}
				</span>
			</div>

			{localError ? (
				<p
					role="alert"
					className="rounded border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-danger)]"
				>
					{localError}
				</p>
			) : null}

			<form
				onSubmit={handleCreate}
				className="rounded-lg border border-[var(--dp-chassis-edge)] bg-[var(--dp-panel)]/70 p-3 space-y-3"
			>
				<p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--dp-ink)]">
					+ Add Course
				</p>
				<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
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
							className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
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
							className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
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
							className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
						/>
					</div>
				</div>
				<button
					type="submit"
					disabled={creating}
					className="duepod-btn-primary duepod-focus rounded px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50"
				>
					{creating ? "Adding..." : "Add course"}
				</button>
			</form>

			{loading ? (
				<p className="font-mono text-xs text-[var(--dp-muted)]">
					Loading courses...
				</p>
			) : courses.length === 0 ? (
				<p className="rounded border border-dashed border-[var(--dp-chassis-edge)] p-4 text-center font-mono text-xs text-[var(--dp-muted)]">
					No courses yet. Add your first class above.
				</p>
			) : (
				<ul className="space-y-2">
					{courses.map((course) => {
						const isBusy = busyCourseId === course.id;
						const isEditing = editingId === course.id;

						return (
							<li
								key={course.id}
								className="rounded-lg border border-[var(--dp-chassis-edge)] bg-[var(--dp-panel)] p-3"
							>
								{isEditing ? (
									<form
										onSubmit={(event) => void handleSaveEdit(event, course.id)}
										className="space-y-2.5"
									>
										<div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
											<input
												aria-label={`Edit course code for ${course.code}`}
												type="text"
												required
												maxLength={40}
												value={editCode}
												onChange={(event) => setEditCode(event.target.value)}
												className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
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
												className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
											/>
											<input
												aria-label={`Edit term for ${course.code}`}
												type="text"
												maxLength={60}
												value={editTerm}
												onChange={(event) => setEditTerm(event.target.value)}
												placeholder="Term (optional)"
												className="duepod-input w-full rounded px-2.5 py-1.5 font-mono text-xs"
											/>
										</div>
										<div className="flex flex-wrap gap-2">
											<button
												type="submit"
												disabled={isBusy}
												className="duepod-btn-primary duepod-focus rounded px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider disabled:opacity-50"
											>
												{isBusy ? "Saving..." : "Save"}
											</button>
											<button
												type="button"
												disabled={isBusy}
												onClick={cancelEdit}
												className="duepod-btn-ghost duepod-focus rounded px-3 py-1 font-mono text-[11px] uppercase tracking-wider disabled:opacity-50"
											>
												Cancel
											</button>
										</div>
									</form>
								) : (
									<div className="flex flex-wrap items-center justify-between gap-2">
										<div className="min-w-0">
											<p className="font-mono text-sm font-bold text-[var(--dp-ink)]">
												{course.code}
											</p>
											<p className="font-mono text-[11px] text-[var(--dp-muted)]">
												{course.professor ?? "No professor"} &middot;{" "}
												{course.term ?? "No term"}
											</p>
										</div>
										<div className="flex shrink-0 gap-1.5">
											<button
												type="button"
												disabled={isBusy}
												onClick={() => startEdit(course)}
												aria-label={`Edit ${course.code}`}
												className="duepod-btn-ghost duepod-focus rounded px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider disabled:opacity-50"
											>
												Edit
											</button>
											<button
												type="button"
												disabled={isBusy}
												onClick={() => void onDeleteCourse(course.id)}
												aria-label={`Delete ${course.code}`}
												className="duepod-focus rounded border border-[var(--dp-danger)]/60 bg-[var(--dp-danger-soft)] px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[var(--dp-danger)] hover:border-[var(--dp-danger)] disabled:opacity-50"
											>
												Delete
											</button>
										</div>
									</div>
								)}
							</li>
						);
					})}
				</ul>
			)}
			<p className="font-mono text-[10px] text-[var(--dp-muted)]">
				Note: A course cannot be deleted while it has deadlines or if it is your
				only course.
			</p>
		</section>
	);
}
