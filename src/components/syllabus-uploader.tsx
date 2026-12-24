"use client";

import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { CourseDTO, DeadlineType } from "@/lib/deadlines/validation";
import {
	MAX_SYLLABUS_SIZE_BYTES,
	type ParseJobDTO,
	type ParseJobStatus,
} from "@/lib/syllabi/validation";

const DEADLINE_TYPES: DeadlineType[] = ["exam", "lab", "project", "quiz"];
const MAX_POLL_ATTEMPTS = 20;
const POLL_INTERVAL_MS = 1000;

interface DraftRow {
	rowId: string;
	title: string;
	courseId: string;
	type: DeadlineType;
	dueAtLocal: string;
	weightPct: string;
}

interface SyllabusUploaderProps {
	courses: CourseDTO[];
	onBatchCreated: () => void;
	onUnauthenticated?: () => void;
}

function isoToDatetimeLocal(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) {
		return "";
	}
	const offsetMs = date.getTimezoneOffset() * 60 * 1000;
	return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function SyllabusUploader({
	courses,
	onBatchCreated,
	onUnauthenticated,
}: SyllabusUploaderProps) {
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [jobStatus, setJobStatus] = useState<ParseJobStatus | null>(null);
	const [jobId, setJobId] = useState<string | null>(null);
	const [uploading, setUploading] = useState(false);
	const [savingBatch, setSavingBatch] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [rows, setRows] = useState<DraftRow[]>([]);
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const nextRowIdRef = useRef(0);

	const createRowId = useCallback(() => {
		nextRowIdRef.current += 1;
		return `draft-${nextRowIdRef.current}`;
	}, []);

	// Keep draft rows aligned when courses are added/deleted in Courses Manager.
	useEffect(() => {
		if (rows.length === 0) return;
		const fallbackId = courses[0]?.id ?? "";
		const validIds = new Set(courses.map((course) => course.id));
		setRows((current) => {
			let changed = false;
			const updated = current.map((row) => {
				if (row.courseId && validIds.has(row.courseId)) {
					return row;
				}
				changed = true;
				return { ...row, courseId: fallbackId };
			});
			return changed ? updated : current;
		});
	}, [courses, rows.length]);

	function applyCompletedJob(job: ParseJobDTO) {
		setJobStatus(job.status);
		if (job.status === "failed") {
			setError(job.errorMessage ?? "Syllabus parsing failed.");
			setRows([]);
			return;
		}
		if (job.status === "completed") {
			const defaultCourseId = courses[0]?.id ?? "";
			const draftRows = (job.extractedItems ?? []).map((item) => ({
				rowId: createRowId(),
				title: item.title,
				courseId: defaultCourseId,
				type: item.type,
				dueAtLocal: isoToDatetimeLocal(item.dueAt),
				weightPct: String(item.weightPct),
			}));
			setRows(draftRows);
			if (draftRows.length === 0) {
				setNotice("Parsing finished, but no deadlines were found.");
			} else {
				setNotice(
					`Extracted ${draftRows.length} draft item(s). Review before saving.`,
				);
			}
		}
	}

	async function pollJobUntilDone(targetJobId: string): Promise<ParseJobDTO> {
		for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
			await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
			const response = await fetch(`/api/syllabi/${targetJobId}`, {
				cache: "no-store",
			});
			if (response.status === 401) {
				onUnauthenticated?.();
				throw new Error("Unauthorized.");
			}
			const data = (await response.json()) as {
				job?: ParseJobDTO;
				error?: string;
			};
			if (!response.ok || !data.job) {
				throw new Error(data.error ?? "Failed to check parse job status.");
			}
			if (data.job.status === "completed" || data.job.status === "failed") {
				return data.job;
			}
		}
		throw new Error("Timed out waiting for syllabus parsing to finish.");
	}

	async function handleUpload(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setNotice(null);
		setRows([]);

		if (!selectedFile) {
			setError("Please select a PDF syllabus file.");
			return;
		}
		if (selectedFile.type !== "application/pdf") {
			setError("Only application/pdf files are allowed.");
			return;
		}
		if (selectedFile.size <= 0 || selectedFile.size > MAX_SYLLABUS_SIZE_BYTES) {
			setError("File must be non-empty and 10 MB or smaller.");
			return;
		}

		setUploading(true);
		setJobStatus(null);
		setJobId(null);

		try {
			const presignRes = await fetch("/api/syllabi/presign", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					filename: selectedFile.name,
					contentType: "application/pdf",
					sizeBytes: selectedFile.size,
				}),
			});
			if (presignRes.status === 401) {
				onUnauthenticated?.();
				return;
			}
			const presignData = (await presignRes.json()) as {
				jobId?: string;
				uploadUrl?: string;
				requiredHeaders?: Record<string, string>;
				status?: ParseJobStatus;
				error?: string;
			};
			if (!presignRes.ok || !presignData.jobId || !presignData.uploadUrl) {
				throw new Error(
					presignData.error ?? "Failed to initialize syllabus upload.",
				);
			}

			setJobId(presignData.jobId);
			setJobStatus(presignData.status ?? "pending_upload");

			const uploadRes = await fetch(presignData.uploadUrl, {
				method: "PUT",
				headers: presignData.requiredHeaders ?? {
					"Content-Type": "application/pdf",
				},
				body: selectedFile,
			});
			if (uploadRes.status === 401) {
				onUnauthenticated?.();
				return;
			}
			if (!uploadRes.ok) {
				let message = "Failed to upload PDF file.";
				try {
					const uploadErr = (await uploadRes.json()) as { error?: string };
					if (uploadErr.error) {
						message = uploadErr.error;
					}
				} catch {
					// R2 may return XML errors; keep generic message.
				}
				throw new Error(message);
			}

			setJobStatus("uploaded");

			const parseRes = await fetch(`/api/syllabi/${presignData.jobId}/parse`, {
				method: "POST",
			});
			if (parseRes.status === 401) {
				onUnauthenticated?.();
				return;
			}
			const parseData = (await parseRes.json()) as {
				job?: ParseJobDTO;
				error?: string;
			};
			if (!parseRes.ok || !parseData.job) {
				throw new Error(parseData.error ?? "Failed to parse syllabus.");
			}

			const finalJob =
				parseData.job.status === "parsing"
					? await pollJobUntilDone(presignData.jobId)
					: parseData.job;

			applyCompletedJob(finalJob);
			setSelectedFile(null);
			if (fileInputRef.current) {
				fileInputRef.current.value = "";
			}
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to process syllabus.",
			);
		} finally {
			setUploading(false);
		}
	}

	function updateRow<K extends keyof DraftRow>(
		rowId: string,
		field: K,
		value: DraftRow[K],
	) {
		setRows((current) =>
			current.map((row) =>
				row.rowId === rowId ? { ...row, [field]: value } : row,
			),
		);
	}

	function removeRow(rowId: string) {
		setRows((current) => current.filter((row) => row.rowId !== rowId));
	}

	async function handleConfirmBatch() {
		setError(null);
		setNotice(null);

		if (rows.length === 0) {
			setError("No draft deadlines to save.");
			return;
		}

		const items: Array<{
			title: string;
			courseId: string;
			type: DeadlineType;
			dueAt: string;
			weightPct: number;
		}> = [];

		for (const row of rows) {
			const trimmedTitle = row.title.trim();
			if (!trimmedTitle) {
				setError("Every row must have a title.");
				return;
			}
			if (!row.courseId) {
				setError("Every row must have a course selected.");
				return;
			}
			const parsedDate = new Date(row.dueAtLocal);
			if (!row.dueAtLocal || Number.isNaN(parsedDate.getTime())) {
				setError(`Invalid due date for "${trimmedTitle}".`);
				return;
			}
			const parsedWeight = Number(row.weightPct);
			if (
				!Number.isFinite(parsedWeight) ||
				parsedWeight < 0 ||
				parsedWeight > 100
			) {
				setError(`Weight must be between 0 and 100 for "${trimmedTitle}".`);
				return;
			}
			items.push({
				title: trimmedTitle,
				courseId: row.courseId,
				type: row.type,
				dueAt: parsedDate.toISOString(),
				weightPct: parsedWeight,
			});
		}

		setSavingBatch(true);
		try {
			const response = await fetch("/api/deadlines/batch", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ items }),
			});
			if (response.status === 401) {
				onUnauthenticated?.();
				return;
			}
			const data = (await response.json()) as {
				createdCount?: number;
				error?: string;
			};
			if (!response.ok) {
				throw new Error(data.error ?? "Failed to save reviewed deadlines.");
			}

			setRows([]);
			setNotice(`Saved ${data.createdCount ?? items.length} deadline(s).`);
			onBatchCreated();
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "Failed to save reviewed deadlines.",
			);
		} finally {
			setSavingBatch(false);
		}
	}

	return (
		<section aria-labelledby="syllabus-upload-heading" className="space-y-4">
			<div className="border-b border-[var(--dp-chassis-edge)] pb-2">
				<h2
					id="syllabus-upload-heading"
					className="font-mono text-sm font-bold uppercase tracking-wider text-[var(--dp-accent)]"
				>
					Import Syllabus PDF
				</h2>
				<p className="font-mono text-[11px] text-[var(--dp-muted)]">
					Upload a PDF (max 10 MB), review extracted items, then commit to your
					semester.
				</p>
			</div>

			<form
				onSubmit={handleUpload}
				className="rounded-lg border border-[var(--dp-chassis-edge)] bg-[var(--dp-panel)] p-3 space-y-3"
			>
				<div className="space-y-1.5">
					<label
						htmlFor="syllabus-pdf-input"
						className="block font-mono text-[11px] uppercase tracking-wider text-[var(--dp-muted)]"
					>
						Syllabus PDF (max 10 MB)
					</label>
					<input
						ref={fileInputRef}
						id="syllabus-pdf-input"
						name="syllabus"
						type="file"
						accept="application/pdf"
						disabled={uploading}
						onChange={(event) => {
							setSelectedFile(event.target.files?.[0] ?? null);
							setError(null);
						}}
						className="duepod-input w-full rounded px-2.5 py-2 font-mono text-xs file:mr-3 file:rounded file:border file:border-[var(--dp-accent)] file:bg-[var(--dp-accent-soft)] file:px-2.5 file:py-1 file:font-mono file:text-[11px] file:font-bold file:uppercase file:text-[var(--dp-accent)]"
					/>
				</div>
				<button
					type="submit"
					disabled={uploading || !selectedFile}
					className="duepod-btn-primary duepod-focus rounded px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50"
				>
					{uploading ? "Uploading & parsing..." : "Upload & parse"}
				</button>
			</form>

			{jobStatus ? (
				<p className="rounded border border-[var(--dp-chassis-edge)] bg-[var(--dp-panel)] px-3 py-2 font-mono text-xs text-[var(--dp-muted)]">
					Parse job status:{" "}
					<strong className="uppercase text-[var(--dp-accent-2)]">
						{jobStatus}
					</strong>
					{jobId ? (
						<span className="ml-1 text-[10px] break-all">(id: {jobId})</span>
					) : null}
				</p>
			) : null}

			{notice ? (
				<output className="block rounded border border-[var(--dp-ok)] bg-[var(--dp-ok-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-ok)]">
					{notice}
				</output>
			) : null}
			{error ? (
				<p
					role="alert"
					className="rounded border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-danger)]"
				>
					{error}
				</p>
			) : null}

			{rows.length > 0 ? (
				<div className="space-y-3 rounded-lg border border-[var(--dp-accent-2)]/60 bg-[var(--dp-panel)] p-3">
					<h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--dp-accent-2)]">
						Review extracted deadlines ({rows.length})
					</h3>
					{courses.length === 0 ? (
						<p
							role="alert"
							className="rounded border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-danger)]"
						>
							No courses found for your account. Create a course before saving.
						</p>
					) : null}
					<div className="overflow-x-auto">
						<table className="w-full min-w-[640px] border-collapse font-mono text-xs">
							<thead>
								<tr className="border-b border-[var(--dp-chassis-edge)] text-left text-[10px] uppercase tracking-wider text-[var(--dp-muted)]">
									<th scope="col" className="pb-2 pr-2">
										Title
									</th>
									<th scope="col" className="pb-2 pr-2">
										Course
									</th>
									<th scope="col" className="pb-2 pr-2">
										Type
									</th>
									<th scope="col" className="pb-2 pr-2">
										Due date
									</th>
									<th scope="col" className="pb-2 pr-2">
										Weight (%)
									</th>
									<th scope="col" className="pb-2">
										Action
									</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-[var(--dp-chassis-edge)]/60">
								{rows.map((row) => (
									<tr key={row.rowId}>
										<td className="py-2 pr-2">
											<input
												aria-label="Deadline title"
												type="text"
												required
												maxLength={200}
												value={row.title}
												onChange={(event) =>
													updateRow(row.rowId, "title", event.target.value)
												}
												className="duepod-input w-full rounded px-2 py-1 text-xs"
											/>
										</td>
										<td className="py-2 pr-2">
											<select
												aria-label="Course"
												value={row.courseId}
												onChange={(event) =>
													updateRow(row.rowId, "courseId", event.target.value)
												}
												className="duepod-input w-full rounded px-2 py-1 text-xs"
											>
												{courses.map((course) => (
													<option key={course.id} value={course.id}>
														{course.code}
													</option>
												))}
											</select>
										</td>
										<td className="py-2 pr-2">
											<select
												aria-label="Deadline type"
												value={row.type}
												onChange={(event) =>
													updateRow(
														row.rowId,
														"type",
														event.target.value as DeadlineType,
													)
												}
												className="duepod-input w-full rounded px-2 py-1 text-xs"
											>
												{DEADLINE_TYPES.map((option) => (
													<option key={option} value={option}>
														{option}
													</option>
												))}
											</select>
										</td>
										<td className="py-2 pr-2">
											<input
												aria-label="Due date"
												type="datetime-local"
												required
												value={row.dueAtLocal}
												onChange={(event) =>
													updateRow(row.rowId, "dueAtLocal", event.target.value)
												}
												className="duepod-input w-full rounded px-2 py-1 text-xs"
											/>
										</td>
										<td className="py-2 pr-2">
											<input
												aria-label="Weight percentage"
												type="number"
												required
												min={0}
												max={100}
												step="any"
												value={row.weightPct}
												onChange={(event) =>
													updateRow(row.rowId, "weightPct", event.target.value)
												}
												className="duepod-input w-20 rounded px-2 py-1 text-xs"
											/>
										</td>
										<td className="py-2">
											<button
												type="button"
												disabled={savingBatch}
												onClick={() => removeRow(row.rowId)}
												className="duepod-focus rounded border border-[var(--dp-danger)]/60 bg-[var(--dp-danger-soft)] px-2 py-1 text-[10px] uppercase tracking-wider text-[var(--dp-danger)] disabled:opacity-50"
											>
												Remove
											</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<div>
						<button
							type="button"
							disabled={savingBatch || courses.length === 0}
							onClick={() => void handleConfirmBatch()}
							className="duepod-btn-primary duepod-focus rounded px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50"
						>
							{savingBatch ? "Saving..." : "Confirm & save deadlines"}
						</button>
					</div>
				</div>
			) : null}
		</section>
	);
}
