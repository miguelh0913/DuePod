import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeadlineDTO } from "@/lib/deadlines/validation";

const mockGetCurrentUser = vi.fn();
const mockListDeadlines = vi.fn();
const mockCreateDeadline = vi.fn();

vi.mock("@/lib/auth/session", () => ({
	getCurrentUser: () => mockGetCurrentUser(),
}));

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

import { CourseNotFoundError } from "@/lib/deadlines/repository";
import { GET, POST } from "./route";

const DEV_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "demo@duepod.edu",
	username: "xX_demo_Xx",
};

const SAMPLE_DEADLINE: DeadlineDTO = {
	id: "22222222-2222-4222-8222-222222222222",
	userId: DEV_USER.id,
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
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-10-14T18:00:00.000Z"));
		mockGetCurrentUser.mockResolvedValue(DEV_USER);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("GET returns 200 with deadlines, mood, and stressPct when status is omitted", async () => {
		mockListDeadlines.mockResolvedValue([SAMPLE_DEADLINE]);

		const request = new NextRequest("http://localhost:3000/api/deadlines");
		const response = await GET(request);
		const body = await response.json();

		expect(response.status).toBe(200);
		// Due in 24h, 25% weight -> round((312/336) * 43.75) = 41% Sweating
		expect(body).toEqual({
			deadlines: [SAMPLE_DEADLINE],
			mood: "Sweating",
			stressPct: 41,
		});
		expect(mockListDeadlines).toHaveBeenCalledWith(DEV_USER.id, undefined);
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
		expect(mockListDeadlines).toHaveBeenCalledWith(DEV_USER.id, "upcoming");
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
			DEV_USER.id,
			"survived",
		);
		expect(mockListDeadlines).toHaveBeenNthCalledWith(
			2,
			DEV_USER.id,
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
		expect(mockCreateDeadline).toHaveBeenCalledWith(DEV_USER.id, {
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

	it("POST returns 404 when target course is missing", async () => {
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
});
