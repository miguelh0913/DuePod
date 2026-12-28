import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetCurrentUser = vi.fn();
const mockRotateCalendarFeed = vi.fn();
const mockRevokeCalendarFeed = vi.fn();
const mockGetCalendarFeedMeta = vi.fn();

vi.mock("@/lib/auth/session", async () => {
	const actual =
		await vi.importActual<typeof import("@/lib/auth/session")>(
			"@/lib/auth/session",
		);
	return { ...actual, getCurrentUser: () => mockGetCurrentUser() };
});

vi.mock("@/lib/calendar/repository", () => ({
	rotateCalendarFeed: (...args: unknown[]) => mockRotateCalendarFeed(...args),
	revokeCalendarFeed: (...args: unknown[]) => mockRevokeCalendarFeed(...args),
	getCalendarFeedMeta: (...args: unknown[]) => mockGetCalendarFeedMeta(...args),
}));

import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import { GET as GET_META } from "./meta/route";
import { DELETE, POST } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
};

describe("/api/calendar/feed management routes", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("rejects unauthenticated requests with 401", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());
		const postRes = await POST(
			new NextRequest("http://localhost:3000/api/calendar/feed", {
				method: "POST",
			}),
		);
		const delRes = await DELETE(
			new NextRequest("http://localhost:3000/api/calendar/feed", {
				method: "DELETE",
			}),
		);
		const metaRes = await GET_META();
		expect(postRes.status).toBe(401);
		expect(delRes.status).toBe(401);
		expect(metaRes.status).toBe(401);
		expect(mockRotateCalendarFeed).not.toHaveBeenCalled();
	});

	it("POST rotates feed and returns feedUrl + webcalUrl with no-store", async () => {
		mockRotateCalendarFeed.mockResolvedValue({
			token: "A".repeat(43),
			createdAt: "2026-12-28T08:00:00.000Z",
			statusFilter: "upcoming",
		});
		const res = await POST(
			new NextRequest("http://localhost:3000/api/calendar/feed", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ statusFilter: "upcoming" }),
			}),
		);
		const body = await res.json();
		expect(res.status).toBe(201);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(body.feedUrl).toContain(`/api/calendar/feed/${"A".repeat(43)}.ics`);
		expect(body.webcalUrl).toMatch(/^webcal:\/\//);
	});

	it("POST rejects invalid statusFilter with 400", async () => {
		const res = await POST(
			new NextRequest("http://localhost:3000/api/calendar/feed", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ statusFilter: "all" }),
			}),
		);
		expect(res.status).toBe(400);
		expect(mockRotateCalendarFeed).not.toHaveBeenCalled();
	});

	it("DELETE revokes feed and returns 204 no-store", async () => {
		mockRevokeCalendarFeed.mockResolvedValue(true);
		const res = await DELETE(
			new NextRequest("http://localhost:3000/api/calendar/feed", {
				method: "DELETE",
			}),
		);
		expect(res.status).toBe(204);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(mockRevokeCalendarFeed).toHaveBeenCalledWith(AUTH_USER.id);
	});

	it("GET /meta returns status metadata without tokenHash", async () => {
		mockGetCalendarFeedMeta.mockResolvedValue({
			active: true,
			createdAt: "2026-12-28T08:00:00.000Z",
			lastAccessedAt: null,
			statusFilter: "upcoming",
		});
		const res = await GET_META();
		const body = await res.json();
		expect(res.status).toBe(200);
		expect(body.active).toBe(true);
		expect(body).not.toHaveProperty("tokenHash");
	});
});
