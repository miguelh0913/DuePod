import { z } from "zod";
import { deadlineTypeSchema } from "@/lib/deadlines/validation";

export const MAX_SYLLABUS_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_EXTRACTED_ITEMS = 50;
export const MAX_BATCH_DEADLINES = 50;
export const MAX_PARSE_JOBS_PER_HOUR = 5;
export const MAX_PDF_TEXT_CHARS = 60_000;
export const MAX_SYLLABUS_PAGES = 50;
export const MAX_PDF_LINES = 5_000;
export const MIN_PDF_TEXT_NON_WS_CHARS = 20;
export const PRESIGN_EXPIRES_IN_SECONDS = 120;
export const PARSE_JOB_WINDOW_MS = 60 * 60 * 1000;

export const parseJobStatusSchema = z.enum([
	"pending_upload",
	"uploaded",
	"parsing",
	"completed",
	"failed",
]);

export function sanitizeDisplayFilename(raw: string): string {
	const basename = raw.split(/[/\\]/).pop() ?? "";
	const withoutControlChars = Array.from(basename)
		.filter((char) => {
			const code = char.charCodeAt(0);
			return code >= 0x20 && code !== 0x7f;
		})
		.join("")
		.trim();
	if (withoutControlChars.length === 0) {
		return "syllabus.pdf";
	}
	return withoutControlChars.slice(0, 200);
}

export const presignUploadSchema = z.strictObject({
	filename: z
		.string()
		.trim()
		.min(1, "Filename is required.")
		.max(255, "Filename must be 255 characters or fewer."),
	contentType: z.literal("application/pdf", {
		message: "Only application/pdf uploads are allowed.",
	}),
	sizeBytes: z
		.number()
		.int("sizeBytes must be an integer.")
		.positive("sizeBytes must be greater than 0.")
		.max(
			MAX_SYLLABUS_SIZE_BYTES,
			`File size must be ${MAX_SYLLABUS_SIZE_BYTES} bytes or fewer.`,
		),
});

export const parseJobIdParamSchema = z.object({
	jobId: z.uuid("jobId must be a valid UUID."),
});

export const deadlineDraftSchema = z.strictObject({
	title: z
		.string()
		.trim()
		.min(1, "Title is required.")
		.max(200, "Title must be 200 characters or fewer."),
	type: deadlineTypeSchema,
	dueAt: z.iso.datetime({
		message: "dueAt must be a valid ISO-8601 datetime.",
	}),
	weightPct: z
		.number()
		.finite("weightPct must be a finite number.")
		.min(0, "weightPct must be at least 0.")
		.max(100, "weightPct must be at most 100."),
});

export const extractionResultSchema = z.strictObject({
	items: z
		.array(deadlineDraftSchema)
		.max(
			MAX_EXTRACTED_ITEMS,
			`Extraction must return at most ${MAX_EXTRACTED_ITEMS} items.`,
		),
});

export type ParseJobStatus = z.infer<typeof parseJobStatusSchema>;
export type PresignUploadInput = z.infer<typeof presignUploadSchema>;
export type DeadlineDraft = z.infer<typeof deadlineDraftSchema>;
export type ExtractionResult = z.infer<typeof extractionResultSchema>;

export interface ParseJobDTO {
	id: string;
	originalFilename: string;
	fileSizeBytes: number;
	status: ParseJobStatus;
	extractedItems: DeadlineDraft[] | null;
	errorMessage: string | null;
	createdAt: string;
	updatedAt: string;
}
