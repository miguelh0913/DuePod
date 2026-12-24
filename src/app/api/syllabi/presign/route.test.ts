import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import { RateLimitExceededError } from "@/lib/syllabi/repository";
import { MAX_SYLLABUS_SIZE_BYTES } from "@/lib/syllabi/validation";

const mockGetCurrentUser = vi.fn();
const mockCreateParseJobWithQuota = vi.fn();
const mockFailParseJob = vi.fn();
const mockCreatePresignedSyllabusUpload = vi.fn();
const mockGenerateSyllabusObjectKey = vi.fn();
const mockIsR2Configured = vi.fn();
const mockGetR2Config = vi.fn();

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
		createParseJobWithQuota: (...args: unknown[]) =>
			mockCreateParseJobWithQuota(...args),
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
		createPresignedSyllabusUpload: (...args: unknown[]) =>
			mockCreatePresignedSyllabusUpload(...args),
		generateSyllabusObjectKey: (...args: unknown[]) =>
			mockGenerateSyllabusObjectKey(...args),
		isR2Configured: () => mockIsR2Configured(),
		getR2Config: () => mockGetR2Config(),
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

describe("POST /api/syllabi/presign", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
		mockIsR2Configured.mockReturnValue(false);
		mockGenerateSyllabusObjectKey.mockReturnValue(OBJECT_KEY);
	});

	it("returns 401 before parsing JSON or validating metadata", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest(
			"http://localhost:3000/api/syllabi/presign",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: "{invalid json",
			},
		);
		const response = await POST(request);
		expect(response.status).toBe(401);
		expect(mockCreateParseJobWithQuota).not.toHaveBeenCalled();
	});

	it("returns 400 on invalid MIME type or oversized file", async () => {
		const badMime = new NextRequest(
			"http://localhost:3000/api/syllabi/presign",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					filename: "notes.txt",
					contentType: "text/plain",
					sizeBytes: 1000,
				}),
			},
		);
		expect((await POST(badMime)).status).toBe(400);

		const tooLarge = new NextRequest(
			"http://localhost:3000/api/syllabi/presign",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					filename: "huge.pdf",
					contentType: "application/pdf",
					sizeBytes: MAX_SYLLABUS_SIZE_BYTES + 1,
				}),
			},
		);
		expect((await POST(tooLarge)).status).toBe(400);
		expect(mockCreateParseJobWithQuota).not.toHaveBeenCalled();
	});

	it("returns 429 with Retry-After when hourly quota is exceeded", async () => {
		mockCreateParseJobWithQuota.mockRejectedValue(
			new RateLimitExceededError(120),
		);

		const request = new NextRequest(
			"http://localhost:3000/api/syllabi/presign",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					filename: "syllabus.pdf",
					contentType: "application/pdf",
					sizeBytes: 1024,
				}),
			},
		);
		const response = await POST(request);

		expect(response.status).toBe(429);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(response.headers.get("Retry-After")).toBe("120");
		expect(response.headers.get("X-RateLimit-Limit")).toBe("5");
		expect(response.headers.get("X-RateLimit-Remaining")).toBe("0");
		expect(response.headers.get("X-RateLimit-Reset")).toBeTruthy();
	});

	it("returns 201 with randomized upload job and only Content-Type requiredHeaders", async () => {
		const now = new Date("2026-10-14T18:00:00.000Z");
		mockCreateParseJobWithQuota.mockResolvedValue({
			id: JOB_ID,
			r2ObjectKey: OBJECT_KEY,
			originalFilename: "evil.pdf",
			fileSizeBytes: 2048,
			status: "pending_upload",
			extractedItems: null,
			errorMessage: null,
			createdAt: now,
			updatedAt: now,
		});
		mockCreatePresignedSyllabusUpload.mockResolvedValue({
			uploadUrl: `/api/syllabi/${JOB_ID}/upload`,
			expiresInSeconds: 300,
			requiredHeaders: { "Content-Type": "application/pdf" },
		});

		const request = new NextRequest(
			"http://localhost:3000/api/syllabi/presign",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					filename: "../../evil.pdf",
					contentType: "application/pdf",
					sizeBytes: 2048,
				}),
			},
		);
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(201);
		expect(body).toEqual({
			jobId: JOB_ID,
			uploadUrl: `/api/syllabi/${JOB_ID}/upload`,
			requiredHeaders: { "Content-Type": "application/pdf" },
			expiresInSeconds: 300,
			status: "pending_upload",
		});
		expect(mockCreateParseJobWithQuota).toHaveBeenCalledWith(AUTH_USER.id, {
			r2ObjectKey: OBJECT_KEY,
			originalFilename: "evil.pdf",
			fileSizeBytes: 2048,
		});
		expect(body).not.toHaveProperty("r2ObjectKey");
		expect(body).not.toHaveProperty("userId");
	});

	it("returns generic 500 on unexpected failure", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockCreateParseJobWithQuota.mockRejectedValue(
			new Error("pg internal secret"),
		);

		const request = new NextRequest(
			"http://localhost:3000/api/syllabi/presign",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					filename: "syllabus.pdf",
					contentType: "application/pdf",
					sizeBytes: 2048,
				}),
			},
		);
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});

	it("enforces auth-first 401 before syllabusBurst 429 shield", async () => {
		mockCreateParseJobWithQuota.mockResolvedValue({
			id: JOB_ID,
			r2ObjectKey: OBJECT_KEY,
			originalFilename: "syllabus.pdf",
			fileSizeBytes: 1024,
			status: "pending_upload",
			extractedItems: null,
			errorMessage: null,
			createdAt: new Date("2026-10-14T18:00:00.000Z"),
			updatedAt: new Date("2026-10-14T18:00:00.000Z"),
		});
		mockCreatePresignedSyllabusUpload.mockResolvedValue({
			uploadUrl: `/api/syllabi/${JOB_ID}/upload`,
			expiresInSeconds: 300,
			requiredHeaders: { "Content-Type": "application/pdf" },
		});

		for (let i = 0; i < 10; i += 1) {
			const res = await POST(
				new NextRequest("http://localhost:3000/api/syllabi/presign", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						filename: "syllabus.pdf",
						contentType: "application/pdf",
						sizeBytes: 1024,
					}),
				}),
			);
			expect(res.status).toBe(201);
		}

		const limited = await POST(
			new NextRequest("http://localhost:3000/api/syllabi/presign", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					filename: "syllabus.pdf",
					contentType: "application/pdf",
					sizeBytes: 1024,
				}),
			}),
		);
		expect(limited.status).toBe(429);
		expect(limited.headers.get("X-RateLimit-Limit")).toBe("10");

		mockGetCurrentUser.mockRejectedValueOnce(new UnauthenticatedError());
		const unauth = await POST(
			new NextRequest("http://localhost:3000/api/syllabi/presign", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: "{bad",
			}),
		);
		expect(unauth.status).toBe(401);
	});
});
