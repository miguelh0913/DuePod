import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import {
	CourseNotFoundError,
	createDeadlinesBatch,
} from "@/lib/deadlines/repository";
import {
	claimParseJobForParsing,
	createParseJobWithQuota,
	getParseJobForUser,
	RateLimitExceededError,
} from "./repository";
import { MAX_PARSE_JOBS_PER_HOUR } from "./validation";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const JOB_ID = "22222222-2222-4222-8222-222222222222";
const COURSE_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_COURSE_ID = "44444444-4444-4444-8444-444444444444";

describe("syllabi & batch deadlines repository", () => {
	it("enforces hourly parse job quota inside a transaction", async () => {
		const now = new Date("2026-10-14T18:00:00.000Z");
		const recentRows = Array.from(
			{ length: MAX_PARSE_JOBS_PER_HOUR },
			(_, idx) => ({
				createdAt: new Date(now.getTime() - (50 - idx * 5) * 60 * 1000),
			}),
		);

		const insert = vi.fn();
		const tx = {
			execute: vi.fn().mockResolvedValue(undefined),
			select: vi.fn(() => ({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockResolvedValue(recentRows),
			})),
			insert,
		};

		const db = {
			transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
				fn(tx),
			),
		} as unknown as Database;

		await expect(
			createParseJobWithQuota(
				USER_ID,
				{
					r2ObjectKey: `syllabi/${USER_ID}/${JOB_ID}.pdf`,
					originalFilename: "syllabus.pdf",
					fileSizeBytes: 1024,
				},
				now,
				db,
			),
		).rejects.toThrow(RateLimitExceededError);
		expect(tx.execute).toHaveBeenCalledTimes(1);
		expect(insert).not.toHaveBeenCalled();
	});

	it("omits r2ObjectKey and userId from getParseJobForUser DTO", async () => {
		const now = new Date("2026-10-14T18:00:00.000Z");
		const db = {
			select: vi.fn(() => ({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				limit: vi.fn().mockResolvedValue([
					{
						id: JOB_ID,
						r2ObjectKey: `syllabi/${USER_ID}/${JOB_ID}.pdf`,
						originalFilename: "syllabus.pdf",
						fileSizeBytes: 2048,
						status: "completed",
						extractedItems: [],
						errorMessage: null,
						createdAt: now,
						updatedAt: now,
					},
				]),
			})),
		} as unknown as Database;

		const job = await getParseJobForUser(USER_ID, JOB_ID, db);
		expect(job).toEqual({
			id: JOB_ID,
			originalFilename: "syllabus.pdf",
			fileSizeBytes: 2048,
			status: "completed",
			extractedItems: [],
			errorMessage: null,
			createdAt: now.toISOString(),
			updatedAt: now.toISOString(),
		});
		expect(job).not.toHaveProperty("r2ObjectKey");
		expect(job).not.toHaveProperty("userId");
	});

	it("returns null when claimParseJobForParsing cannot transition state", async () => {
		const db = {
			update: vi.fn(() => ({
				set: vi.fn(() => ({
					where: vi.fn(() => ({
						returning: vi.fn().mockResolvedValue([]),
					})),
				})),
			})),
		} as unknown as Database;

		const claimed = await claimParseJobForParsing(
			USER_ID,
			JOB_ID,
			new Date(),
			db,
		);
		expect(claimed).toBeNull();
	});

	it("aborts batch insert transaction if any courseId is missing or cross-user", async () => {
		const insert = vi.fn();
		const tx = {
			select: vi.fn(() => ({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockResolvedValue([{ id: COURSE_ID, code: "ORGO 201" }]),
			})),
			insert,
		};

		const db = {
			transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
				fn(tx),
			),
		} as unknown as Database;

		await expect(
			createDeadlinesBatch(
				USER_ID,
				[
					{
						title: "Owned item",
						type: "quiz",
						dueAt: "2026-10-15T18:00:00.000Z",
						weightPct: 5,
						courseId: COURSE_ID,
					},
					{
						title: "Foreign course item",
						type: "exam",
						dueAt: "2026-10-20T18:00:00.000Z",
						weightPct: 25,
						courseId: OTHER_COURSE_ID,
					},
				],
				db,
			),
		).rejects.toThrow(CourseNotFoundError);

		expect(insert).not.toHaveBeenCalled();
	});

	it("inserts all batch items atomically and returns DeadlineDTOs without userId", async () => {
		const dueAt = new Date("2026-10-15T18:00:00.000Z");
		const insertedRows = [
			{
				id: "55555555-5555-4555-8555-555555555555",
				userId: USER_ID,
				courseId: COURSE_ID,
				title: "Quiz 1",
				type: "quiz" as const,
				dueAt,
				weightPct: 5,
				status: "upcoming" as const,
				completedAt: null,
			},
			{
				id: "66666666-6666-4666-8666-666666666666",
				userId: USER_ID,
				courseId: COURSE_ID,
				title: "Midterm",
				type: "exam" as const,
				dueAt,
				weightPct: 25,
				status: "upcoming" as const,
				completedAt: null,
			},
		];

		const tx = {
			select: vi.fn(() => ({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockResolvedValue([{ id: COURSE_ID, code: "ORGO 201" }]),
			})),
			insert: vi.fn(() => ({
				values: vi.fn(() => ({
					returning: vi.fn().mockResolvedValue(insertedRows),
				})),
			})),
		};

		const db = {
			transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
				fn(tx),
			),
		} as unknown as Database;

		const created = await createDeadlinesBatch(
			USER_ID,
			insertedRows.map((row) => ({
				title: row.title,
				type: row.type,
				dueAt: row.dueAt.toISOString(),
				weightPct: row.weightPct,
				courseId: row.courseId,
			})),
			db,
		);

		expect(created).toHaveLength(2);
		expect(created[0]).toEqual({
			id: insertedRows[0]?.id,
			courseId: COURSE_ID,
			courseCode: "ORGO 201",
			title: "Quiz 1",
			type: "quiz",
			dueAt: dueAt.toISOString(),
			weightPct: 5,
			status: "upcoming",
			completedAt: null,
		});
		expect(created[0]).not.toHaveProperty("userId");
	});
});
