import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";

const mockGetCurrentUser = vi.fn();
const mockListCoursesForUser = vi.fn();
const mockCreateCourse = vi.fn();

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
	createCourse: (...args: unknown[]) => mockCreateCourse(...args),
}));

import { GET, POST } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};

const SAMPLE_COURSE = {
	id: "33333333-3333-4333-8333-333333333333",
	code: "ORGO 201",
	professor: "Dr. Skeleton",
	term: "Fall 2026",
};

describe("/api/courses", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	describe("GET", () => {
		it("returns 401 when unauthenticated", async () => {
			mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

			const response = await GET();
			expect(response.status).toBe(401);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(mockListCoursesForUser).not.toHaveBeenCalled();
		});

		it("returns 200 with user-scoped courses without userId or syllabusKey", async () => {
			mockListCoursesForUser.mockResolvedValue([SAMPLE_COURSE]);

			const response = await GET();
			const body = await response.json();

			expect(response.status).toBe(200);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(body).toEqual({ courses: [SAMPLE_COURSE] });
			expect(body.courses[0]).not.toHaveProperty("userId");
			expect(body.courses[0]).not.toHaveProperty("syllabusKey");
			expect(mockListCoursesForUser).toHaveBeenCalledWith(AUTH_USER.id);
		});

		it("returns generic 500 on unexpected DB error", async () => {
			const consoleSpy = vi
				.spyOn(console, "error")
				.mockImplementation(() => {});
			mockListCoursesForUser.mockRejectedValue(new Error("pg internal"));

			const response = await GET();
			const body = await response.json();

			expect(response.status).toBe(500);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(body).toEqual({ error: "Internal server error." });
			consoleSpy.mockRestore();
		});
	});

	describe("POST", () => {
		it("returns 401 before validating JSON body", async () => {
			mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

			const request = new NextRequest("http://localhost:3000/api/courses", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: "{bad json",
			});
			const response = await POST(request);

			expect(response.status).toBe(401);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(mockCreateCourse).not.toHaveBeenCalled();
		});

		it("returns 400 on invalid JSON, missing code, or extra fields", async () => {
			const badBodies = [
				"{bad json",
				JSON.stringify({}),
				JSON.stringify({ code: "   " }),
				JSON.stringify({ code: "A".repeat(41) }),
				JSON.stringify({ code: "CS 101", userId: AUTH_USER.id }),
				JSON.stringify({ code: "CS 101", syllabusKey: "secret/key.pdf" }),
			];

			for (const body of badBodies) {
				const request = new NextRequest("http://localhost:3000/api/courses", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body,
				});
				const response = await POST(request);
				expect(response.status).toBe(400);
				expect(response.headers.get("Cache-Control")).toBe("no-store");
			}

			expect(mockCreateCourse).not.toHaveBeenCalled();
		});

		it("creates course and returns 201 clean DTO with no-store", async () => {
			mockCreateCourse.mockResolvedValue(SAMPLE_COURSE);

			const request = new NextRequest("http://localhost:3000/api/courses", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					code: "  ORGO 201  ",
					professor: "Dr. Skeleton",
					term: "Fall 2026",
				}),
			});
			const response = await POST(request);
			const body = await response.json();

			expect(response.status).toBe(201);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(body).toEqual({ course: SAMPLE_COURSE });
			expect(body.course).not.toHaveProperty("userId");
			expect(body.course).not.toHaveProperty("syllabusKey");
			expect(mockCreateCourse).toHaveBeenCalledWith(AUTH_USER.id, {
				code: "ORGO 201",
				professor: "Dr. Skeleton",
				term: "Fall 2026",
			});
		});

		it("normalizes empty optional strings to null", async () => {
			mockCreateCourse.mockResolvedValue({
				...SAMPLE_COURSE,
				professor: null,
				term: null,
			});

			const request = new NextRequest("http://localhost:3000/api/courses", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ code: "ORGO 201", professor: "   ", term: "" }),
			});
			const response = await POST(request);

			expect(response.status).toBe(201);
			expect(mockCreateCourse).toHaveBeenCalledWith(AUTH_USER.id, {
				code: "ORGO 201",
				professor: null,
				term: null,
			});
		});

		it("returns generic 500 with no-store on unexpected DB error", async () => {
			const consoleSpy = vi
				.spyOn(console, "error")
				.mockImplementation(() => {});
			mockCreateCourse.mockRejectedValue(new Error("pg connection lost"));

			const request = new NextRequest("http://localhost:3000/api/courses", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ code: "CS 101" }),
			});
			const response = await POST(request);
			const body = await response.json();

			expect(response.status).toBe(500);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(body).toEqual({ error: "Internal server error." });
			consoleSpy.mockRestore();
		});

		it("returns 401 before 429 even when userWrite limit is exhausted", async () => {
			mockCreateCourse.mockResolvedValue(SAMPLE_COURSE);
			for (let i = 0; i < 60; i += 1) {
				const res = await POST(
					new NextRequest("http://localhost:3000/api/courses", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ code: "CS 101" }),
					}),
				);
				expect(res.status).toBe(201);
			}

			const limited = await POST(
				new NextRequest("http://localhost:3000/api/courses", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ code: "CS 101" }),
				}),
			);
			expect(limited.status).toBe(429);
			expect(limited.headers.get("X-RateLimit-Limit")).toBe("60");
			expect(limited.headers.get("Retry-After")).toBeTruthy();

			mockGetCurrentUser.mockRejectedValueOnce(new UnauthenticatedError());
			const unauth = await POST(
				new NextRequest("http://localhost:3000/api/courses", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: "{bad json",
				}),
			);
			expect(unauth.status).toBe(401);
		});
	});
});
