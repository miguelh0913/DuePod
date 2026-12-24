import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DeadlineDTO } from "@/lib/deadlines/validation";

const mockGetCurrentUser = vi.fn();
const mockUpdateDeadlineStatus = vi.fn();
const mockDeleteDeadline = vi.fn();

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
	updateDeadlineStatus: (...args: unknown[]) =>
		mockUpdateDeadlineStatus(...args),
	deleteDeadline: (...args: unknown[]) => mockDeleteDeadline(...args),
}));

import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import { DELETE, PATCH } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
};

const DEADLINE_ID = "22222222-2222-4222-8222-222222222222";

const SAMPLE_DEADLINE: DeadlineDTO = {
	id: DEADLINE_ID,
	courseId: "33333333-3333-4333-8333-333333333333",
	courseCode: "ORGO 201",
	title: "Midterm Exam",
	type: "exam",
	dueAt: "2026-10-15T18:00:00.000Z",
	weightPct: 25,
	status: "upcoming",
	completedAt: null,
};

function makeContext(id: string) {
	return { params: Promise.resolve({ id }) };
}

describe("/api/deadlines/[id] route handlers", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("PATCH returns 401 before validating param UUID or JSON body", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest(
			"http://localhost:3000/api/deadlines/not-a-uuid",
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: "{bad json",
			},
		);
		const response = await PATCH(request, makeContext("not-a-uuid"));
		const body = await response.json();

		expect(response.status).toBe(401);
		expect(body).toEqual({ error: "Unauthorized." });
		expect(mockUpdateDeadlineStatus).not.toHaveBeenCalled();
	});

	it("DELETE returns 401 before validating param UUID", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest(
			"http://localhost:3000/api/deadlines/not-a-uuid",
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext("not-a-uuid"));
		const body = await response.json();

		expect(response.status).toBe(401);
		expect(body).toEqual({ error: "Unauthorized." });
		expect(mockDeleteDeadline).not.toHaveBeenCalled();
	});

	it("PATCH marks an upcoming deadline survived and returns 200 without userId", async () => {
		const updated: DeadlineDTO = {
			...SAMPLE_DEADLINE,
			status: "survived",
			completedAt: "2026-10-14T18:00:00.000Z",
		};
		mockUpdateDeadlineStatus.mockResolvedValue(updated);

		const request = new NextRequest(
			`http://localhost:3000/api/deadlines/${DEADLINE_ID}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: "survived" }),
			},
		);
		const response = await PATCH(request, makeContext(DEADLINE_ID));
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body).toEqual({ deadline: updated });
		expect(body.deadline).not.toHaveProperty("userId");
		expect(mockUpdateDeadlineStatus).toHaveBeenCalledWith(
			AUTH_USER.id,
			DEADLINE_ID,
			"survived",
		);
	});

	it("PATCH marks a survived deadline upcoming and returns 200", async () => {
		mockUpdateDeadlineStatus.mockResolvedValue(SAMPLE_DEADLINE);

		const request = new NextRequest(
			`http://localhost:3000/api/deadlines/${DEADLINE_ID}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: "upcoming" }),
			},
		);
		const response = await PATCH(request, makeContext(DEADLINE_ID));
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body).toEqual({ deadline: SAMPLE_DEADLINE });
		expect(mockUpdateDeadlineStatus).toHaveBeenCalledWith(
			AUTH_USER.id,
			DEADLINE_ID,
			"upcoming",
		);
	});

	it("PATCH returns 400 on invalid UUID without calling repository", async () => {
		const request = new NextRequest(
			"http://localhost:3000/api/deadlines/not-a-uuid",
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: "survived" }),
			},
		);
		const response = await PATCH(request, makeContext("not-a-uuid"));

		expect(response.status).toBe(400);
		expect(mockUpdateDeadlineStatus).not.toHaveBeenCalled();
	});

	it("PATCH returns 400 on invalid JSON body without calling repository", async () => {
		const request = new NextRequest(
			`http://localhost:3000/api/deadlines/${DEADLINE_ID}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: "{bad json",
			},
		);
		const response = await PATCH(request, makeContext(DEADLINE_ID));

		expect(response.status).toBe(400);
		expect(mockUpdateDeadlineStatus).not.toHaveBeenCalled();
	});

	it("PATCH returns 400 on invalid status, empty body, or unknown fields", async () => {
		const payloads = [
			{},
			{ status: "archived" },
			{ status: "survived", title: "Nope" },
			{ status: "survived", userId: AUTH_USER.id },
		];

		for (const payload of payloads) {
			const request = new NextRequest(
				`http://localhost:3000/api/deadlines/${DEADLINE_ID}`,
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
				},
			);
			const response = await PATCH(request, makeContext(DEADLINE_ID));
			expect(response.status).toBe(400);
		}

		expect(mockUpdateDeadlineStatus).not.toHaveBeenCalled();
	});

	it("PATCH returns 404 when deadline is missing or owned by another user", async () => {
		mockUpdateDeadlineStatus.mockResolvedValue(null);

		const request = new NextRequest(
			`http://localhost:3000/api/deadlines/${DEADLINE_ID}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: "survived" }),
			},
		);
		const response = await PATCH(request, makeContext(DEADLINE_ID));

		expect(response.status).toBe(404);
		expect(mockUpdateDeadlineStatus).toHaveBeenCalledWith(
			AUTH_USER.id,
			DEADLINE_ID,
			"survived",
		);
	});

	it("PATCH returns generic 500 JSON on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockUpdateDeadlineStatus.mockRejectedValue(
			new Error("PG fatal: disk full"),
		);

		const request = new NextRequest(
			`http://localhost:3000/api/deadlines/${DEADLINE_ID}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: "survived" }),
			},
		);
		const response = await PATCH(request, makeContext(DEADLINE_ID));
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});

	it("DELETE returns 204 with empty body when deleted", async () => {
		mockDeleteDeadline.mockResolvedValue(true);

		const request = new NextRequest(
			`http://localhost:3000/api/deadlines/${DEADLINE_ID}`,
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext(DEADLINE_ID));

		expect(response.status).toBe(204);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.text()).toBe("");
		expect(mockDeleteDeadline).toHaveBeenCalledWith(AUTH_USER.id, DEADLINE_ID);
	});

	it("DELETE returns 400 on invalid UUID without calling repository", async () => {
		const request = new NextRequest(
			"http://localhost:3000/api/deadlines/not-a-uuid",
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext("not-a-uuid"));

		expect(response.status).toBe(400);
		expect(mockDeleteDeadline).not.toHaveBeenCalled();
	});

	it("DELETE returns 404 when deadline is missing or owned by another user", async () => {
		mockDeleteDeadline.mockResolvedValue(false);

		const request = new NextRequest(
			`http://localhost:3000/api/deadlines/${DEADLINE_ID}`,
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext(DEADLINE_ID));

		expect(response.status).toBe(404);
		expect(mockDeleteDeadline).toHaveBeenCalledWith(AUTH_USER.id, DEADLINE_ID);
	});

	it("DELETE returns generic 500 JSON on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockDeleteDeadline.mockRejectedValue(
			new Error("PG fatal: connection reset"),
		);

		const request = new NextRequest(
			`http://localhost:3000/api/deadlines/${DEADLINE_ID}`,
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext(DEADLINE_ID));
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
