import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeadlineDTO } from "@/lib/deadlines/validation";

const mockGetCurrentUser = vi.fn();
const mockListDeadlines = vi.fn();
const mockCreateDeadline = vi.fn();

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
		listDeadlines: (...args: unknown[]) => mockListDeadlines(...args),
		createDeadline: (...args: unknown[]) => mockCreateDeadline(...args),
	};
});

import { UnauthenticatedError } from "@/lib/auth/session";
import { CourseNotFoundError } from "@/lib/deadlines/repository";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import { GET, POST } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
};

const SAMPLE_DEADLINE: DeadlineDTO = {
	id: "22222222-2222-4222-8222-222222222222",
	courseId: "33333333-3333-4333-8333-333333333333",
	courseCode: "ORGO 201",
	title: "Midterm Exam",
	type: "exam",
	dueAt: "2026-10-15T18:00:00.000Z",
	weightPct: 25,
	status: "upcoming",
	completedAt: null,
};

describe("/api/deadlines route handlers", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-10-14T18:00:00.000Z"));
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("GET returns 401 before validating invalid query params", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest(
			"http://localhost:3000/api/deadlines?status=invalid",
		);
		const response = await GET(request);
		const body = await response.json();

		expect(response.status).toBe(401);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ error: "Unauthorized." });
		expect(mockListDeadlines).not.toHaveBeenCalled();
	});

	it("POST returns 401 before parsing invalid JSON or body", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest("http://localhost:3000/api/deadlines", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{not valid json",
		});
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(401);
		expect(body).toEqual({ error: "Unauthorized." });
		expect(mockCreateDeadline).not.toHaveBeenCalled();
	});

	it("GET returns 200 with deadlines without userId, mood, and stressPct", async () => {
		mockListDeadlines.mockResolvedValue([SAMPLE_DEADLINE]);

		const request = new NextRequest("http://localhost:3000/api/deadlines");
		const response = await GET(request);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({
			deadlines: [SAMPLE_DEADLINE],
			mood: "Sweating",
			stressPct: 41,
		});
		expect(body.deadlines[0]).not.toHaveProperty("userId");
		expect(mockListDeadlines).toHaveBeenCalledWith(AUTH_USER.id, undefined);
	});

	it("GET passes valid status filter to repository", async () => {
		mockListDeadlines.mockResolvedValue([SAMPLE_DEADLINE]);

		const request = new NextRequest(
			"http://localhost:3000/api/deadlines?status=upcoming",
		);
		const response = await GET(request);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body).toEqual({
			deadlines: [SAMPLE_DEADLINE],
			mood: "Sweating",
			stressPct: 41,
		});
		expect(mockListDeadlines).toHaveBeenCalledWith(AUTH_USER.id, "upcoming");
	});

	it("GET ?status=survived computes mood from upcoming deadlines", async () => {
		const survivedDeadline: DeadlineDTO = {
			...SAMPLE_DEADLINE,
			id: "44444444-4444-4444-8444-444444444444",
			status: "survived",
			completedAt: "2026-10-14T12:00:00.000Z",
		};
		mockListDeadlines
			.mockResolvedValueOnce([survivedDeadline])
			.mockResolvedValueOnce([SAMPLE_DEADLINE]);

		const request = new NextRequest(
			"http://localhost:3000/api/deadlines?status=survived",
		);
		const response = await GET(request);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body).toEqual({
			deadlines: [survivedDeadline],
			mood: "Sweating",
			stressPct: 41,
		});
		expect(mockListDeadlines).toHaveBeenNthCalledWith(
			1,
			AUTH_USER.id,
			"survived",
		);
		expect(mockListDeadlines).toHaveBeenNthCalledWith(
			2,
			AUTH_USER.id,
			"upcoming",
		);
	});

	it("GET returns 400 on invalid status without calling repository", async () => {
		const request = new NextRequest(
			"http://localhost:3000/api/deadlines?status=invalid",
		);
		const response = await GET(request);

		expect(response.status).toBe(400);
		expect(mockListDeadlines).not.toHaveBeenCalled();
	});

	it("GET returns generic 500 JSON on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockListDeadlines.mockRejectedValue(
			new Error("DETAIL: Key (user_id)=secret violates constraint"),
		);

		const request = new NextRequest("http://localhost:3000/api/deadlines");
		const response = await GET(request);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});

	it("POST with valid payload returns 201 with created deadline", async () => {
		mockCreateDeadline.mockResolvedValue(SAMPLE_DEADLINE);

		const request = new NextRequest("http://localhost:3000/api/deadlines", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Midterm Exam",
				type: "exam",
				dueAt: "2026-10-15T18:00:00.000Z",
				weightPct: 25,
			}),
		});
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(201);
		expect(body).toEqual({ deadline: SAMPLE_DEADLINE });
		expect(body.deadline).not.toHaveProperty("userId");
		expect(mockCreateDeadline).toHaveBeenCalledWith(AUTH_USER.id, {
			title: "Midterm Exam",
			type: "exam",
			dueAt: "2026-10-15T18:00:00.000Z",
			weightPct: 25,
		});
	});

	it("POST with invalid JSON returns 400", async () => {
		const request = new NextRequest("http://localhost:3000/api/deadlines", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{not valid json",
		});
		const response = await POST(request);

		expect(response.status).toBe(400);
		expect(mockCreateDeadline).not.toHaveBeenCalled();
	});

	it("POST with out-of-range weightPct returns 400 without calling repository", async () => {
		const request = new NextRequest("http://localhost:3000/api/deadlines", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Midterm Exam",
				type: "exam",
				dueAt: "2026-10-15T18:00:00.000Z",
				weightPct: 120,
			}),
		});
		const response = await POST(request);

		expect(response.status).toBe(400);
		expect(mockCreateDeadline).not.toHaveBeenCalled();
	});

	it("POST returns 404 when target course is missing or belongs to another user", async () => {
		mockCreateDeadline.mockRejectedValue(
			new CourseNotFoundError(SAMPLE_DEADLINE.courseId),
		);

		const request = new NextRequest("http://localhost:3000/api/deadlines", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Midterm Exam",
				type: "exam",
				dueAt: "2026-10-15T18:00:00.000Z",
				weightPct: 25,
				courseId: SAMPLE_DEADLINE.courseId,
			}),
		});
		const response = await POST(request);

		expect(response.status).toBe(404);
	});

	it("POST returns generic 500 JSON on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockCreateDeadline.mockRejectedValue(
			new Error("insert into deadlines failed: internal pg detail"),
		);

		const request = new NextRequest("http://localhost:3000/api/deadlines", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Midterm Exam",
				type: "exam",
				dueAt: "2026-10-15T18:00:00.000Z",
				weightPct: 25,
			}),
		});
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
