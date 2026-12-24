import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	ExtractionTimeoutError,
	ExtractionValidationError,
} from "@/lib/ai/syllabus-extractor";
import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import type { ParseJobDTO } from "@/lib/syllabi/validation";

const mockGetCurrentUser = vi.fn();
const mockGetParseJobRowForUser = vi.fn();
const mockClaimParseJobForParsing = vi.fn();
const mockCompleteParseJob = vi.fn();
const mockFailParseJob = vi.fn();
const mockReadSyllabusBytesBounded = vi.fn();
const mockExtractPdfText = vi.fn();
const mockExtractDeadlinesFromSyllabusText = vi.fn();

vi.mock("@/lib/auth/session", async () => {
	const actual =
		await vi.importActual<typeof import("@/lib/auth/session")>(
			"@/lib/auth/session",
		);
	return {
		...actual,
		getCurrentUser: () => mockGetCurrentUser(),
	};
});

vi.mock("@/lib/syllabi/repository", async () => {
	const actual = await vi.importActual<
		typeof import("@/lib/syllabi/repository")
	>("@/lib/syllabi/repository");
	return {
		...actual,
		getParseJobRowForUser: (...args: unknown[]) =>
			mockGetParseJobRowForUser(...args),
		claimParseJobForParsing: (...args: unknown[]) =>
			mockClaimParseJobForParsing(...args),
		completeParseJob: (...args: unknown[]) => mockCompleteParseJob(...args),
		failParseJob: (...args: unknown[]) => mockFailParseJob(...args),
	};
});

vi.mock("@/lib/storage/r2", async () => {
	const actual =
		await vi.importActual<typeof import("@/lib/storage/r2")>(
			"@/lib/storage/r2",
		);
	return {
		...actual,
		readSyllabusBytesBounded: (...args: unknown[]) =>
			mockReadSyllabusBytesBounded(...args),
	};
});

vi.mock("@/lib/syllabi/pdf", async () => {
	const actual =
		await vi.importActual<typeof import("@/lib/syllabi/pdf")>(
			"@/lib/syllabi/pdf",
		);
	return {
		...actual,
		extractPdfText: (...args: unknown[]) => mockExtractPdfText(...args),
	};
});

vi.mock("@/lib/ai/syllabus-extractor", async () => {
	const actual = await vi.importActual<
		typeof import("@/lib/ai/syllabus-extractor")
	>("@/lib/ai/syllabus-extractor");
	return {
		...actual,
		extractDeadlinesFromSyllabusText: (...args: unknown[]) =>
			mockExtractDeadlinesFromSyllabusText(...args),
	};
});

import { POST } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
};

const JOB_ID = "22222222-2222-4222-8222-222222222222";
const OBJECT_KEY = `syllabi/${AUTH_USER.id}/${JOB_ID}.pdf`;
const VALID_PDF_BYTES = new TextEncoder().encode("%PDF-1.7\nMidterm Oct 15");
const NOW = new Date("2026-10-14T18:00:00.000Z");

const INTERNAL_JOB = {
	id: JOB_ID,
	r2ObjectKey: OBJECT_KEY,
	originalFilename: "syllabus.pdf",
	fileSizeBytes: VALID_PDF_BYTES.byteLength,
	status: "uploaded" as const,
	extractedItems: null,
	errorMessage: null,
	createdAt: NOW,
	updatedAt: NOW,
};

function makeContext(jobId: string) {
	return { params: Promise.resolve({ jobId }) };
}

function makeJobDTO(overrides: Partial<ParseJobDTO> = {}): ParseJobDTO {
	return {
		id: JOB_ID,
		originalFilename: "syllabus.pdf",
		fileSizeBytes: VALID_PDF_BYTES.byteLength,
		status: "completed",
		extractedItems: [],
		errorMessage: null,
		createdAt: NOW.toISOString(),
		updatedAt: NOW.toISOString(),
		...overrides,
	};
}

describe("POST /api/syllabi/[jobId]/parse", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
		mockGetParseJobRowForUser.mockResolvedValue(INTERNAL_JOB);
		mockClaimParseJobForParsing.mockResolvedValue({
			...INTERNAL_JOB,
			status: "parsing",
		});
		mockReadSyllabusBytesBounded.mockResolvedValue(VALID_PDF_BYTES);
		mockExtractPdfText.mockResolvedValue(
			"ORGO 201 Midterm Exam scheduled for October 15, 2026 worth 25%.",
		);
	});

	it("returns 401 before validating jobId", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const response = await POST(
			new NextRequest("http://localhost:3000/api/syllabi/bad/parse", {
				method: "POST",
			}),
			makeContext("bad"),
		);
		expect(response.status).toBe(401);
		expect(mockGetParseJobRowForUser).not.toHaveBeenCalled();
	});

	it("returns 404 on missing or cross-user job (IDOR protection)", async () => {
		mockGetParseJobRowForUser.mockResolvedValue(null);

		const response = await POST(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
				method: "POST",
			}),
			makeContext(JOB_ID),
		);
		expect(response.status).toBe(404);
		expect(mockClaimParseJobForParsing).not.toHaveBeenCalled();
	});

	it("returns 409 when job is already claimed/completed/failed", async () => {
		mockClaimParseJobForParsing.mockResolvedValue(null);

		const response = await POST(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
				method: "POST",
			}),
			makeContext(JOB_ID),
		);
		expect(response.status).toBe(409);
		expect(mockExtractDeadlinesFromSyllabusText).not.toHaveBeenCalled();
	});

	it("fails job cleanly without calling AI when PDF has fewer than 20 non-whitespace chars", async () => {
		mockExtractPdfText.mockResolvedValue("   too   short   ");
		const failedDTO = makeJobDTO({
			status: "failed",
			extractedItems: null,
			errorMessage:
				"PDF does not contain enough selectable text. Scanned image-only PDFs are not supported yet.",
		});
		mockFailParseJob.mockResolvedValue(failedDTO);

		const response = await POST(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
				method: "POST",
			}),
			makeContext(JOB_ID),
		);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body.job.status).toBe("failed");
		expect(body.job.errorMessage).toMatch(/selectable text/i);
		expect(mockExtractDeadlinesFromSyllabusText).not.toHaveBeenCalled();
		expect(mockFailParseJob).toHaveBeenCalledTimes(1);
	});

	it("transitions job to failed on invalid PDF magic bytes, AI validation error, or timeout", async () => {
		mockReadSyllabusBytesBounded.mockResolvedValueOnce(
			new TextEncoder().encode("<html>bad</html>"),
		);
		mockFailParseJob.mockResolvedValueOnce(
			makeJobDTO({
				status: "failed",
				extractedItems: null,
				errorMessage: "File is not a valid PDF document.",
			}),
		);
		const badPdfRes = await POST(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
				method: "POST",
			}),
			makeContext(JOB_ID),
		);
		expect((await badPdfRes.json()).job.status).toBe("failed");

		mockExtractDeadlinesFromSyllabusText.mockRejectedValueOnce(
			new ExtractionValidationError(),
		);
		mockFailParseJob.mockResolvedValueOnce(
			makeJobDTO({
				status: "failed",
				extractedItems: null,
				errorMessage: "AI extraction returned invalid deadline data.",
			}),
		);
		const invalidAiRes = await POST(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
				method: "POST",
			}),
			makeContext(JOB_ID),
		);
		expect((await invalidAiRes.json()).job.status).toBe("failed");

		mockExtractDeadlinesFromSyllabusText.mockRejectedValueOnce(
			new ExtractionTimeoutError(),
		);
		mockFailParseJob.mockResolvedValueOnce(
			makeJobDTO({
				status: "failed",
				extractedItems: null,
				errorMessage: "AI extraction timed out. Please try again.",
			}),
		);
		const timeoutRes = await POST(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
				method: "POST",
			}),
			makeContext(JOB_ID),
		);
		expect((await timeoutRes.json()).job.status).toBe("failed");
	});

	it("completes parsing and returns finalized DTO without userId or r2ObjectKey", async () => {
		const drafts = [
			{
				title: "Midterm Exam",
				type: "exam" as const,
				dueAt: "2026-10-15T23:59:00.000Z",
				weightPct: 25,
			},
		];
		mockExtractDeadlinesFromSyllabusText.mockResolvedValue(drafts);
		mockCompleteParseJob.mockResolvedValue(
			makeJobDTO({ status: "completed", extractedItems: drafts }),
		);

		const response = await POST(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
				method: "POST",
			}),
			makeContext(JOB_ID),
		);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body.job.status).toBe("completed");
		expect(body.job.extractedItems).toEqual(drafts);
		expect(body.job).not.toHaveProperty("userId");
		expect(body.job).not.toHaveProperty("r2ObjectKey");
	});

	it("returns 429 after 10 parse bursts and still checks 401 first", async () => {
		mockGetParseJobRowForUser.mockResolvedValue(null);

		for (let i = 0; i < 10; i += 1) {
			const res = await POST(
				new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
					method: "POST",
				}),
				makeContext(JOB_ID),
			);
			expect(res.status).toBe(404);
		}

		const limited = await POST(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
				method: "POST",
			}),
			makeContext(JOB_ID),
		);
		expect(limited.status).toBe(429);
		expect(limited.headers.get("Cache-Control")).toBe("no-store");
		expect(limited.headers.get("X-RateLimit-Limit")).toBe("10");

		mockGetCurrentUser.mockRejectedValueOnce(new UnauthenticatedError());
		const unauth = await POST(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/parse`, {
				method: "POST",
			}),
			makeContext(JOB_ID),
		);
		expect(unauth.status).toBe(401);
	});
});
