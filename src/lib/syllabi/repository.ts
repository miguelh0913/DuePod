import "server-only";
import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import { type Database, getDb } from "@/db";
import { type ParseJob, parseJobs } from "@/db/schema";
import {
	type DeadlineDraft,
	MAX_PARSE_JOBS_PER_HOUR,
	PARSE_JOB_WINDOW_MS,
	type ParseJobDTO,
	type ParseJobStatus,
} from "./validation";

export class RateLimitExceededError extends Error {
	readonly retryAfterSeconds: number;

	constructor(retryAfterSeconds: number) {
		super(
			`Upload rate limit exceeded. Maximum ${MAX_PARSE_JOBS_PER_HOUR} syllabi per hour.`,
		);
		this.name = "RateLimitExceededError";
		this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
	}
}

export interface CreateParseJobInput {
	r2ObjectKey: string;
	originalFilename: string;
	fileSizeBytes: number;
}

export interface InternalParseJob {
	id: string;
	r2ObjectKey: string;
	originalFilename: string;
	fileSizeBytes: number;
	status: ParseJobStatus;
	extractedItems: DeadlineDraft[] | null;
	errorMessage: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const MAX_ERROR_MESSAGE_LENGTH = 500;

function mapRowToInternal(row: Omit<ParseJob, "userId">): InternalParseJob {
	return {
		id: row.id,
		r2ObjectKey: row.r2ObjectKey,
		originalFilename: row.originalFilename,
		fileSizeBytes: row.fileSizeBytes,
		status: row.status,
		extractedItems: row.extractedItems ?? null,
		errorMessage: row.errorMessage ?? null,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

export function toParseJobDTO(job: InternalParseJob): ParseJobDTO {
	return {
		id: job.id,
		originalFilename: job.originalFilename,
		fileSizeBytes: job.fileSizeBytes,
		status: job.status,
		extractedItems: job.extractedItems,
		errorMessage: job.errorMessage,
		createdAt: job.createdAt.toISOString(),
		updatedAt: job.updatedAt.toISOString(),
	};
}

export async function createParseJobWithQuota(
	userId: string,
	input: CreateParseJobInput,
	now: Date = new Date(),
	db?: Database,
): Promise<InternalParseJob> {
	const client = db ?? getDb();
	const windowStart = new Date(now.getTime() - PARSE_JOB_WINDOW_MS);

	return client.transaction(async (tx) => {
		// Serialize quota checks per user so concurrent presign requests cannot exceed the hourly cap.
		await tx.execute(
			sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`,
		);

		const recentJobs = await tx
			.select({ createdAt: parseJobs.createdAt })
			.from(parseJobs)
			.where(
				and(
					eq(parseJobs.userId, userId),
					gte(parseJobs.createdAt, windowStart),
				),
			)
			.orderBy(asc(parseJobs.createdAt));

		if (recentJobs.length >= MAX_PARSE_JOBS_PER_HOUR) {
			const oldest = recentJobs[0];
			const retryAtMs = oldest
				? oldest.createdAt.getTime() + PARSE_JOB_WINDOW_MS
				: now.getTime() + PARSE_JOB_WINDOW_MS;
			const retryAfterSeconds = Math.max(
				1,
				Math.ceil((retryAtMs - now.getTime()) / 1000),
			);
			throw new RateLimitExceededError(retryAfterSeconds);
		}

		const [inserted] = await tx
			.insert(parseJobs)
			.values({
				userId,
				r2ObjectKey: input.r2ObjectKey,
				originalFilename: input.originalFilename,
				fileSizeBytes: input.fileSizeBytes,
				status: "pending_upload",
				createdAt: now,
				updatedAt: now,
			})
			.returning({
				id: parseJobs.id,
				r2ObjectKey: parseJobs.r2ObjectKey,
				originalFilename: parseJobs.originalFilename,
				fileSizeBytes: parseJobs.fileSizeBytes,
				status: parseJobs.status,
				extractedItems: parseJobs.extractedItems,
				errorMessage: parseJobs.errorMessage,
				createdAt: parseJobs.createdAt,
				updatedAt: parseJobs.updatedAt,
			});

		if (!inserted) {
			throw new Error("Failed to create parse job.");
		}

		return mapRowToInternal(inserted);
	});
}

export async function getParseJobRowForUser(
	userId: string,
	jobId: string,
	db?: Database,
): Promise<InternalParseJob | null> {
	const client = db ?? getDb();
	const [row] = await client
		.select({
			id: parseJobs.id,
			r2ObjectKey: parseJobs.r2ObjectKey,
			originalFilename: parseJobs.originalFilename,
			fileSizeBytes: parseJobs.fileSizeBytes,
			status: parseJobs.status,
			extractedItems: parseJobs.extractedItems,
			errorMessage: parseJobs.errorMessage,
			createdAt: parseJobs.createdAt,
			updatedAt: parseJobs.updatedAt,
		})
		.from(parseJobs)
		.where(and(eq(parseJobs.id, jobId), eq(parseJobs.userId, userId)))
		.limit(1);

	return row ? mapRowToInternal(row) : null;
}

export async function getParseJobForUser(
	userId: string,
	jobId: string,
	db?: Database,
): Promise<ParseJobDTO | null> {
	const row = await getParseJobRowForUser(userId, jobId, db);
	return row ? toParseJobDTO(row) : null;
}

export async function markParseJobUploaded(
	userId: string,
	jobId: string,
	actualSizeBytes: number,
	now: Date = new Date(),
	db?: Database,
): Promise<InternalParseJob | null> {
	const client = db ?? getDb();
	const [updated] = await client
		.update(parseJobs)
		.set({
			status: "uploaded",
			fileSizeBytes: actualSizeBytes,
			updatedAt: now,
		})
		.where(
			and(
				eq(parseJobs.id, jobId),
				eq(parseJobs.userId, userId),
				eq(parseJobs.status, "pending_upload"),
			),
		)
		.returning({
			id: parseJobs.id,
			r2ObjectKey: parseJobs.r2ObjectKey,
			originalFilename: parseJobs.originalFilename,
			fileSizeBytes: parseJobs.fileSizeBytes,
			status: parseJobs.status,
			extractedItems: parseJobs.extractedItems,
			errorMessage: parseJobs.errorMessage,
			createdAt: parseJobs.createdAt,
			updatedAt: parseJobs.updatedAt,
		});

	return updated ? mapRowToInternal(updated) : null;
}

export async function claimParseJobForParsing(
	userId: string,
	jobId: string,
	now: Date = new Date(),
	db?: Database,
): Promise<InternalParseJob | null> {
	const client = db ?? getDb();
	const [claimed] = await client
		.update(parseJobs)
		.set({
			status: "parsing",
			errorMessage: null,
			updatedAt: now,
		})
		.where(
			and(
				eq(parseJobs.id, jobId),
				eq(parseJobs.userId, userId),
				inArray(parseJobs.status, ["pending_upload", "uploaded"]),
			),
		)
		.returning({
			id: parseJobs.id,
			r2ObjectKey: parseJobs.r2ObjectKey,
			originalFilename: parseJobs.originalFilename,
			fileSizeBytes: parseJobs.fileSizeBytes,
			status: parseJobs.status,
			extractedItems: parseJobs.extractedItems,
			errorMessage: parseJobs.errorMessage,
			createdAt: parseJobs.createdAt,
			updatedAt: parseJobs.updatedAt,
		});

	return claimed ? mapRowToInternal(claimed) : null;
}

export async function completeParseJob(
	userId: string,
	jobId: string,
	items: DeadlineDraft[],
	now: Date = new Date(),
	db?: Database,
): Promise<ParseJobDTO | null> {
	const client = db ?? getDb();
	const [updated] = await client
		.update(parseJobs)
		.set({
			status: "completed",
			extractedItems: items,
			errorMessage: null,
			updatedAt: now,
		})
		.where(and(eq(parseJobs.id, jobId), eq(parseJobs.userId, userId)))
		.returning({
			id: parseJobs.id,
			r2ObjectKey: parseJobs.r2ObjectKey,
			originalFilename: parseJobs.originalFilename,
			fileSizeBytes: parseJobs.fileSizeBytes,
			status: parseJobs.status,
			extractedItems: parseJobs.extractedItems,
			errorMessage: parseJobs.errorMessage,
			createdAt: parseJobs.createdAt,
			updatedAt: parseJobs.updatedAt,
		});

	return updated ? toParseJobDTO(mapRowToInternal(updated)) : null;
}

export async function failParseJob(
	userId: string,
	jobId: string,
	sanitizedMessage: string,
	now: Date = new Date(),
	db?: Database,
): Promise<ParseJobDTO | null> {
	const client = db ?? getDb();
	const safeMessage = sanitizedMessage
		.trim()
		.slice(0, MAX_ERROR_MESSAGE_LENGTH);
	const [updated] = await client
		.update(parseJobs)
		.set({
			status: "failed",
			errorMessage: safeMessage || "Syllabus parsing failed.",
			updatedAt: now,
		})
		.where(and(eq(parseJobs.id, jobId), eq(parseJobs.userId, userId)))
		.returning({
			id: parseJobs.id,
			r2ObjectKey: parseJobs.r2ObjectKey,
			originalFilename: parseJobs.originalFilename,
			fileSizeBytes: parseJobs.fileSizeBytes,
			status: parseJobs.status,
			extractedItems: parseJobs.extractedItems,
			errorMessage: parseJobs.errorMessage,
			createdAt: parseJobs.createdAt,
			updatedAt: parseJobs.updatedAt,
		});

	return updated ? toParseJobDTO(mapRowToInternal(updated)) : null;
}
