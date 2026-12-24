import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { CourseNotFoundError } from "@/lib/deadlines/repository";
import type { DeadlineDTO } from "@/lib/deadlines/validation";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";

const mockGetCurrentUser = vi.fn();
const mockCreateDeadlinesBatch = vi.fn();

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
		createDeadlinesBatch: (...args: unknown[]) =>
			mockCreateDeadlinesBatch(...args),
	};
});

import { POST } from "./route";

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
	dueAt: "2026-10-15T23:59:00.000Z",
	weightPct: 25,
	status: "upcoming",
	completedAt: null,
};

describe("POST /api/deadlines/batch", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 before validating JSON body", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest(
			"http://localhost:3000/api/deadlines/batch",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: "{bad json",
			},
		);
		const response = await POST(request);
		expect(response.status).toBe(401);
		expect(mockCreateDeadlinesBatch).not.toHaveBeenCalled();
	});

	it("returns 400 for empty items, >50 items, or unknown userId field", async () => {
		const validItem = {
			title: "Quiz 1",
			type: "quiz",
			dueAt: "2026-10-15T23:59:00.000Z",
			weightPct: 5,
			courseId: COURSE_ID,
		};

		for (const payload of [
			{ items: [] },
			{ items: Array.from({ length: 51 }, () => validItem) },
			{ items: [{ ...validItem, userId: AUTH_USER.id }] },
		]) {
			const request = new NextRequest(
				"http://localhost:3000/api/deadlines/batch",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
				},
			);
			expect((await POST(request)).status).toBe(400);
		}
		expect(mockCreateDeadlinesBatch).not.toHaveBeenCalled();
	});

	it("returns 404 when any courseId is missing or belongs to another user", async () => {
		mockCreateDeadlinesBatch.mockRejectedValue(
			new CourseNotFoundError(COURSE_ID),
		);

		const request = new NextRequest(
			"http://localhost:3000/api/deadlines/batch",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					items: [
						{
							title: "Midterm Exam",
							type: "exam",
							dueAt: "2026-10-15T23:59:00.000Z",
							weightPct: 25,
							courseId: COURSE_ID,
						},
					],
				}),
			},
		);
		expect((await POST(request)).status).toBe(404);
	});

	it("returns 201 with createdCount and DeadlineDTOs without userId", async () => {
		mockCreateDeadlinesBatch.mockResolvedValue([SAMPLE_DEADLINE]);

		const request = new NextRequest(
			"http://localhost:3000/api/deadlines/batch",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					items: [
						{
							title: "Midterm Exam",
							type: "exam",
							dueAt: "2026-10-15T23:59:00.000Z",
							weightPct: 25,
							courseId: COURSE_ID,
						},
					],
				}),
			},
		);
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(201);
		expect(body).toEqual({
			createdCount: 1,
			deadlines: [SAMPLE_DEADLINE],
		});
		expect(body.deadlines[0]).not.toHaveProperty("userId");
	});

	it("returns generic 500 on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockCreateDeadlinesBatch.mockRejectedValue(new Error("pg crash"));

		const request = new NextRequest(
			"http://localhost:3000/api/deadlines/batch",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					items: [
						{
							title: "Midterm Exam",
							type: "exam",
							dueAt: "2026-10-15T23:59:00.000Z",
							weightPct: 25,
							courseId: COURSE_ID,
						},
					],
				}),
			},
		);
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
