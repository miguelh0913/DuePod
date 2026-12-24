import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeadlineDTO } from "@/lib/deadlines/validation";

const mockGetCurrentUser = vi.fn();
const mockGetCourseForUser = vi.fn();
const mockListDeadlinesForExport = vi.fn();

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

vi.mock("@/lib/deadlines/repository", async () => {
	const actual = await vi.importActual<
		typeof import("@/lib/deadlines/repository")
	>("@/lib/deadlines/repository");
	return {
		...actual,
		getCourseForUser: (...args: unknown[]) => mockGetCourseForUser(...args),
		listDeadlinesForExport: (...args: unknown[]) =>
			mockListDeadlinesForExport(...args),
	};
});

import { UnauthenticatedError } from "@/lib/auth/session";
import { RATE_LIMIT_SPECS, resetInMemoryRateLimits } from "@/lib/rate-limit";
import { GET } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
};

const COURSE_ID = "33333333-3333-4333-8333-333333333333";

const SAMPLE_DEADLINE: DeadlineDTO = {
	id: "22222222-2222-4222-8222-222222222222",
	courseId: COURSE_ID,
	courseCode: "ORGO 201",
	title: "Midterm Exam",
	type: "exam",
	dueAt: "2026-10-15T18:00:00.000Z",
	weightPct: 25,
	status: "upcoming",
	completedAt: null,
};

describe("GET /api/calendar/export.ics", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-10-14T18:00:00.000Z"));
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
		mockListDeadlinesForExport.mockResolvedValue([SAMPLE_DEADLINE]);
		mockGetCourseForUser.mockResolvedValue({
			id: COURSE_ID,
			code: "ORGO 201",
			professor: "Dr. Skeleton",
			term: "Fall 2026",
		});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("returns 401 before rate limiting or validating query params", async () => {
		// Exhaust the rate limit for AUTH_USER first to prove 401 runs before 429.
		const limit = RATE_LIMIT_SPECS.calendarExport.limit;
		for (let i = 0; i < limit; i += 1) {
			const res = await GET(
				new NextRequest("http://localhost:3000/api/calendar/export.ics"),
			);
			expect(res.status).toBe(200);
		}

		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());
		mockListDeadlinesForExport.mockClear();

		const response = await GET(
			new NextRequest(
				"http://localhost:3000/api/calendar/export.ics?status=&courseId=invalid",
			),
		);

		expect(response.status).toBe(401);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.json()).toEqual({ error: "Unauthorized." });
		expect(mockGetCourseForUser).not.toHaveBeenCalled();
		expect(mockListDeadlinesForExport).not.toHaveBeenCalled();
	});

	it("enforces per-user sliding-window rate limit with 429 and standard headers", async () => {
		const limit = RATE_LIMIT_SPECS.calendarExport.limit;
		for (let i = 0; i < limit; i += 1) {
			const res = await GET(
				new NextRequest("http://localhost:3000/api/calendar/export.ics"),
			);
			expect(res.status).toBe(200);
		}

		const blocked = await GET(
			new NextRequest("http://localhost:3000/api/calendar/export.ics"),
		);

		expect(blocked.status).toBe(429);
		expect(blocked.headers.get("Cache-Control")).toBe("no-store");
		expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThanOrEqual(
			1,
		);
		expect(blocked.headers.get("X-RateLimit-Limit")).toBe(String(limit));
		expect(blocked.headers.get("X-RateLimit-Remaining")).toBe("0");
		expect(
			Number(blocked.headers.get("X-RateLimit-Reset")),
		).toBeGreaterThanOrEqual(1);
	});

	it("exports upcoming deadlines by default with RFC 5545 and security headers", async () => {
		const response = await GET(
			new NextRequest("http://localhost:3000/api/calendar/export.ics"),
		);
		const body = await response.text();

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"text/calendar; charset=utf-8",
		);
		expect(response.headers.get("Content-Disposition")).toBe(
			'attachment; filename="duepod-deadlines.ics"',
		);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(body).toContain("BEGIN:VCALENDAR\r\n");
		expect(body).toContain("BEGIN:VEVENT\r\n");
		expect(body).toContain("BEGIN:VALARM\r\n");
		expect(body).not.toContain(AUTH_USER.id);
		expect(mockListDeadlinesForExport).toHaveBeenCalledWith(AUTH_USER.id, {
			status: "upcoming",
			courseId: undefined,
		});
	});

	it("rejects explicit empty or invalid query params with 400", async () => {
		for (const query of [
			"?status=",
			"?status=bogus",
			"?courseId=",
			"?courseId=not-a-uuid",
		]) {
			const response = await GET(
				new NextRequest(
					`http://localhost:3000/api/calendar/export.ics${query}`,
				),
			);
			expect(response.status).toBe(400);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
		}
		expect(mockGetCourseForUser).not.toHaveBeenCalled();
		expect(mockListDeadlinesForExport).not.toHaveBeenCalled();
	});

	it("returns 404 when courseId is missing or owned by another user", async () => {
		mockGetCourseForUser.mockResolvedValue(null);

		const response = await GET(
			new NextRequest(
				`http://localhost:3000/api/calendar/export.ics?courseId=${COURSE_ID}`,
			),
		);

		expect(response.status).toBe(404);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockGetCourseForUser).toHaveBeenCalledWith(AUTH_USER.id, COURSE_ID);
		expect(mockListDeadlinesForExport).not.toHaveBeenCalled();
	});

	it("passes validated status and owned courseId to repository", async () => {
		const response = await GET(
			new NextRequest(
				`http://localhost:3000/api/calendar/export.ics?status=survived&courseId=${COURSE_ID}`,
			),
		);

		expect(response.status).toBe(200);
		expect(mockGetCourseForUser).toHaveBeenCalledWith(AUTH_USER.id, COURSE_ID);
		expect(mockListDeadlinesForExport).toHaveBeenCalledWith(AUTH_USER.id, {
			status: "survived",
			courseId: COURSE_ID,
		});
	});

	it("returns generic 500 JSON on unexpected repository error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockListDeadlinesForExport.mockRejectedValue(
			new Error("secret database error details"),
		);

		const response = await GET(
			new NextRequest("http://localhost:3000/api/calendar/export.ics"),
		);

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.json()).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
