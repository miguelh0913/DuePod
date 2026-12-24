import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";

const mockGetCurrentUser = vi.fn();
const mockIsLocalStorageEnabled = vi.fn();
const mockWriteLocalSyllabusBytes = vi.fn();
const mockGetParseJobRowForUser = vi.fn();
const mockMarkParseJobUploaded = vi.fn();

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

vi.mock("@/lib/storage/r2", async () => {
	const actual =
		await vi.importActual<typeof import("@/lib/storage/r2")>(
			"@/lib/storage/r2",
		);
	return {
		...actual,
		isLocalStorageEnabled: () => mockIsLocalStorageEnabled(),
		writeLocalSyllabusBytes: (...args: unknown[]) =>
			mockWriteLocalSyllabusBytes(...args),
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
		markParseJobUploaded: (...args: unknown[]) =>
			mockMarkParseJobUploaded(...args),
	};
});

import { PUT } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
};

const JOB_ID = "22222222-2222-4222-8222-222222222222";
const OBJECT_KEY = `syllabi/${AUTH_USER.id}/${JOB_ID}.pdf`;

function makeContext(jobId: string) {
	return { params: Promise.resolve({ jobId }) };
}

function makeJob(status = "pending_upload") {
	const now = new Date("2026-10-14T18:00:00.000Z");
	return {
		id: JOB_ID,
		r2ObjectKey: OBJECT_KEY,
		originalFilename: "syllabus.pdf",
		fileSizeBytes: 100,
		status,
		extractedItems: null,
		errorMessage: null,
		createdAt: now,
		updatedAt: now,
	};
}

describe("PUT /api/syllabi/[jobId]/upload", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockIsLocalStorageEnabled.mockReturnValue(true);
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 404 when local storage is disabled (production or R2 configured)", async () => {
		mockIsLocalStorageEnabled.mockReturnValue(false);

		const request = new NextRequest(
			`http://localhost:3000/api/syllabi/${JOB_ID}/upload`,
			{ method: "PUT" },
		);
		const response = await PUT(request, makeContext(JOB_ID));
		expect(response.status).toBe(404);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockGetCurrentUser).not.toHaveBeenCalled();
	});

	it("real isLocalStorageEnabled() returns false in production even without R2 env vars", async () => {
		const { isLocalStorageEnabled: realIsLocalStorageEnabled } =
			await vi.importActual<typeof import("@/lib/storage/r2")>(
				"@/lib/storage/r2",
			);
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("R2_ACCOUNT_ID", "");
		vi.stubEnv("R2_ENDPOINT", "");
		vi.stubEnv("R2_ACCESS_KEY_ID", "");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "");
		vi.stubEnv("R2_BUCKET_NAME", "");

		expect(realIsLocalStorageEnabled()).toBe(false);
		vi.unstubAllEnvs();
	});

	it("returns 401 before validating params or body", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest(
			"http://localhost:3000/api/syllabi/bad-id/upload",
			{ method: "PUT", headers: { "Content-Type": "text/plain" }, body: "hi" },
		);
		const response = await PUT(request, makeContext("bad-id"));
		expect(response.status).toBe(401);
		expect(mockGetParseJobRowForUser).not.toHaveBeenCalled();
	});

	it("returns 400 on invalid MIME type or invalid PDF magic bytes", async () => {
		const wrongMime = new NextRequest(
			`http://localhost:3000/api/syllabi/${JOB_ID}/upload`,
			{
				method: "PUT",
				headers: { "Content-Type": "text/plain" },
				body: "%PDF-1.7\nhello",
			},
		);
		expect((await PUT(wrongMime, makeContext(JOB_ID))).status).toBe(400);

		mockGetParseJobRowForUser.mockResolvedValue(makeJob("pending_upload"));
		const badMagic = new NextRequest(
			`http://localhost:3000/api/syllabi/${JOB_ID}/upload`,
			{
				method: "PUT",
				headers: { "Content-Type": "application/pdf" },
				body: "<html>not a pdf</html>",
			},
		);
		expect((await PUT(badMagic, makeContext(JOB_ID))).status).toBe(400);
		expect(mockWriteLocalSyllabusBytes).not.toHaveBeenCalled();
	});

	it("returns 404 for missing or cross-user job and 409 for invalid status", async () => {
		mockGetParseJobRowForUser.mockResolvedValue(null);
		const missingRes = await PUT(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/upload`, {
				method: "PUT",
				headers: { "Content-Type": "application/pdf" },
				body: "%PDF-1.7\ncontent",
			}),
			makeContext(JOB_ID),
		);
		expect(missingRes.status).toBe(404);

		mockGetParseJobRowForUser.mockResolvedValue(makeJob("uploaded"));
		const conflictRes = await PUT(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}/upload`, {
				method: "PUT",
				headers: { "Content-Type": "application/pdf" },
				body: "%PDF-1.7\ncontent",
			}),
			makeContext(JOB_ID),
		);
		expect(conflictRes.status).toBe(409);
	});

	it("stores valid PDF bytes and transitions job to uploaded", async () => {
		mockGetParseJobRowForUser.mockResolvedValue(makeJob("pending_upload"));
		mockWriteLocalSyllabusBytes.mockResolvedValue(undefined);
		mockMarkParseJobUploaded.mockResolvedValue(makeJob("uploaded"));

		const payload = "%PDF-1.7\nvalid syllabus bytes";
		const request = new NextRequest(
			`http://localhost:3000/api/syllabi/${JOB_ID}/upload`,
			{
				method: "PUT",
				headers: { "Content-Type": "application/pdf" },
				body: payload,
			},
		);
		const response = await PUT(request, makeContext(JOB_ID));
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body).toEqual({ jobId: JOB_ID, status: "uploaded" });
		expect(mockWriteLocalSyllabusBytes).toHaveBeenCalledTimes(1);
		expect(mockMarkParseJobUploaded).toHaveBeenCalledWith(
			AUTH_USER.id,
			JOB_ID,
			payload.length,
		);
	});
});
