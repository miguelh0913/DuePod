import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import type { ParseJobDTO } from "@/lib/syllabi/validation";

const mockGetCurrentUser = vi.fn();
const mockGetParseJobForUser = vi.fn();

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

vi.mock("@/lib/syllabi/repository", () => ({
	getParseJobForUser: (...args: unknown[]) => mockGetParseJobForUser(...args),
}));

import { GET } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
};

const JOB_ID = "22222222-2222-4222-8222-222222222222";

const SAMPLE_JOB: ParseJobDTO = {
	id: JOB_ID,
	originalFilename: "syllabus.pdf",
	fileSizeBytes: 4096,
	status: "completed",
	extractedItems: [],
	errorMessage: null,
	createdAt: "2026-10-14T18:00:00.000Z",
	updatedAt: "2026-10-14T18:00:10.000Z",
};

function makeContext(jobId: string) {
	return { params: Promise.resolve({ jobId }) };
}

describe("GET /api/syllabi/[jobId]", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 before validating jobId", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const response = await GET(
			new NextRequest("http://localhost:3000/api/syllabi/not-a-uuid"),
			makeContext("not-a-uuid"),
		);
		expect(response.status).toBe(401);
		expect(mockGetParseJobForUser).not.toHaveBeenCalled();
	});

	it("returns 400 on invalid UUID", async () => {
		const response = await GET(
			new NextRequest("http://localhost:3000/api/syllabi/not-a-uuid"),
			makeContext("not-a-uuid"),
		);
		expect(response.status).toBe(400);
		expect(mockGetParseJobForUser).not.toHaveBeenCalled();
	});

	it("returns 404 on missing or cross-user job", async () => {
		mockGetParseJobForUser.mockResolvedValue(null);

		const response = await GET(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}`),
			makeContext(JOB_ID),
		);
		expect(response.status).toBe(404);
		expect(mockGetParseJobForUser).toHaveBeenCalledWith(AUTH_USER.id, JOB_ID);
	});

	it("returns 200 with sanitized ParseJobDTO", async () => {
		mockGetParseJobForUser.mockResolvedValue(SAMPLE_JOB);

		const response = await GET(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}`),
			makeContext(JOB_ID),
		);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body).toEqual({ job: SAMPLE_JOB });
		expect(body.job).not.toHaveProperty("userId");
		expect(body.job).not.toHaveProperty("r2ObjectKey");
	});

	it("returns generic 500 on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockGetParseJobForUser.mockRejectedValue(new Error("db secret"));

		const response = await GET(
			new NextRequest(`http://localhost:3000/api/syllabi/${JOB_ID}`),
			makeContext(JOB_ID),
		);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
