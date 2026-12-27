import { describe, expect, it } from "vitest";
import { batchCreateDeadlinesSchema } from "@/lib/deadlines/validation";
import {
	extractionResultSchema,
	MAX_EXTRACTED_ITEMS,
	MAX_SYLLABUS_SIZE_BYTES,
	parseJobIdParamSchema,
	presignUploadSchema,
	sanitizeDisplayFilename,
} from "./validation";

const VALID_COURSE_ID = "33333333-3333-4333-8333-333333333333";

describe("syllabi validation", () => {
	it("accepts valid PDF presign metadata", () => {
		const result = presignUploadSchema.safeParse({
			filename: "orgo-201-syllabus.pdf",
			contentType: "application/pdf",
			sizeBytes: 1024,
		});
		expect(result.success).toBe(true);
	});

	it("rejects non-PDF MIME types, oversized/zero files, and unknown fields", () => {
		expect(
			presignUploadSchema.safeParse({
				filename: "notes.txt",
				contentType: "text/plain",
				sizeBytes: 1024,
			}).success,
		).toBe(false);

		expect(
			presignUploadSchema.safeParse({
				filename: "empty.pdf",
				contentType: "application/pdf",
				sizeBytes: 0,
			}).success,
		).toBe(false);

		expect(
			presignUploadSchema.safeParse({
				filename: "huge.pdf",
				contentType: "application/pdf",
				sizeBytes: MAX_SYLLABUS_SIZE_BYTES + 1,
			}).success,
		).toBe(false);

		expect(
			presignUploadSchema.safeParse({
				filename: "ok.pdf",
				contentType: "application/pdf",
				sizeBytes: 512,
				userId: "evil",
			}).success,
		).toBe(false);
	});

	it("sanitizes display filenames safely", () => {
		expect(sanitizeDisplayFilename("../../etc/passwd.pdf")).toBe("passwd.pdf");
		expect(sanitizeDisplayFilename("C:\\tmp\\my\u0000file.pdf")).toBe(
			"myfile.pdf",
		);
		expect(sanitizeDisplayFilename("   ")).toBe("syllabus.pdf");
		expect(sanitizeDisplayFilename(`${"a".repeat(250)}.pdf`).length).toBe(200);
	});

	it("validates jobId UUID params", () => {
		expect(
			parseJobIdParamSchema.safeParse({ jobId: VALID_COURSE_ID }).success,
		).toBe(true);
		expect(
			parseJobIdParamSchema.safeParse({ jobId: "not-a-uuid" }).success,
		).toBe(false);
	});

	it("accepts valid parser extraction payloads and rejects malformed/out-of-bounds output", () => {
		expect(
			extractionResultSchema.safeParse({
				items: [
					{
						title: "Midterm Exam",
						type: "exam",
						dueAt: "2026-10-15T23:59:00.000Z",
						weightPct: 25,
					},
				],
			}).success,
		).toBe(true);

		const tooMany = Array.from({ length: MAX_EXTRACTED_ITEMS + 1 }, (_, i) => ({
			title: `Item ${i}`,
			type: "quiz" as const,
			dueAt: "2026-10-15T23:59:00.000Z",
			weightPct: 1,
		}));
		expect(extractionResultSchema.safeParse({ items: tooMany }).success).toBe(
			false,
		);

		expect(
			extractionResultSchema.safeParse({
				items: [
					{
						title: "x".repeat(201),
						type: "exam",
						dueAt: "2026-10-15T23:59:00.000Z",
						weightPct: 10,
					},
				],
			}).success,
		).toBe(false);

		expect(
			extractionResultSchema.safeParse({
				items: [
					{
						title: "Bad type",
						type: "homework",
						dueAt: "2026-10-15T23:59:00.000Z",
						weightPct: 10,
					},
				],
			}).success,
		).toBe(false);

		expect(
			extractionResultSchema.safeParse({
				items: [
					{
						title: "Bad date",
						type: "exam",
						dueAt: "next Friday",
						weightPct: 10,
					},
				],
			}).success,
		).toBe(false);

		expect(
			extractionResultSchema.safeParse({
				items: [
					{
						title: "Bad weight",
						type: "exam",
						dueAt: "2026-10-15T23:59:00.000Z",
						weightPct: 101,
					},
				],
			}).success,
		).toBe(false);

		expect(
			extractionResultSchema.safeParse({
				items: [
					{
						title: "Injected field",
						type: "exam",
						dueAt: "2026-10-15T23:59:00.000Z",
						weightPct: 10,
						userId: "attacker",
					},
				],
			}).success,
		).toBe(false);
	});

	it("validates batch deadline arrays (1-50 items, strict fields)", () => {
		const validItem = {
			title: "Lab 1",
			type: "lab" as const,
			dueAt: "2026-10-20T23:59:00.000Z",
			weightPct: 10,
			courseId: VALID_COURSE_ID,
		};

		expect(
			batchCreateDeadlinesSchema.safeParse({ items: [validItem] }).success,
		).toBe(true);
		expect(batchCreateDeadlinesSchema.safeParse({ items: [] }).success).toBe(
			false,
		);
		expect(
			batchCreateDeadlinesSchema.safeParse({
				items: Array.from({ length: 51 }, () => validItem),
			}).success,
		).toBe(false);
		expect(
			batchCreateDeadlinesSchema.safeParse({
				items: [{ ...validItem, userId: "evil" }],
			}).success,
		).toBe(false);
	});
});
