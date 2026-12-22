import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";

const mockGetCurrentUser = vi.fn();
const mockListCoursesForUser = vi.fn();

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

vi.mock("@/lib/deadlines/repository", () => ({
	listCoursesForUser: (...args: unknown[]) => mockListCoursesForUser(...args),
}));

import { GET } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
};

describe("GET /api/courses", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 when unauthenticated", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const response = await GET();
		expect(response.status).toBe(401);
		expect(mockListCoursesForUser).not.toHaveBeenCalled();
	});

	it("returns 200 with user-scoped courses without userId or syllabusKey", async () => {
		const sampleCourse = {
			id: "33333333-3333-4333-8333-333333333333",
			code: "ORGO 201",
			professor: "Dr. Skeleton",
			term: "Fall 2026",
		};
		mockListCoursesForUser.mockResolvedValue([sampleCourse]);

		const response = await GET();
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body).toEqual({ courses: [sampleCourse] });
		expect(body.courses[0]).not.toHaveProperty("userId");
		expect(body.courses[0]).not.toHaveProperty("syllabusKey");
		expect(mockListCoursesForUser).toHaveBeenCalledWith(AUTH_USER.id);
	});

	it("returns generic 500 on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockListCoursesForUser.mockRejectedValue(new Error("pg internal"));

		const response = await GET();
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
