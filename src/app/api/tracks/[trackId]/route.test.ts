import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";

const mockGetCurrentUser = vi.fn();
const mockDeleteTrackForUser = vi.fn();
const mockDeleteTrackObjectBestEffort = vi.fn();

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

vi.mock("@/lib/tracks/repository", () => ({
	deleteTrackForUser: (...args: unknown[]) => mockDeleteTrackForUser(...args),
}));

vi.mock("@/lib/storage/r2", () => ({
	deleteTrackObjectBestEffort: (...args: unknown[]) =>
		mockDeleteTrackObjectBestEffort(...args),
}));

import { DELETE } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};
const TRACK_ID = "22222222-2222-4222-8222-222222222222";

describe("DELETE /api/tracks/[trackId]", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 when unauthenticated", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());
		const res = await DELETE(
			new NextRequest(`http://localhost:3000/api/tracks/${TRACK_ID}`, {
				method: "DELETE",
			}),
			{ params: Promise.resolve({ trackId: TRACK_ID }) },
		);
		expect(res.status).toBe(401);
	});

	it("returns 400 for non-UUID trackId", async () => {
		const res = await DELETE(
			new NextRequest("http://localhost:3000/api/tracks/not-a-uuid", {
				method: "DELETE",
			}),
			{ params: Promise.resolve({ trackId: "not-a-uuid" }) },
		);
		expect(res.status).toBe(400);
	});

	it("returns 404 when track is missing or belongs to another user", async () => {
		mockDeleteTrackForUser.mockResolvedValue(null);
		const res = await DELETE(
			new NextRequest(`http://localhost:3000/api/tracks/${TRACK_ID}`, {
				method: "DELETE",
			}),
			{ params: Promise.resolve({ trackId: TRACK_ID }) },
		);
		expect(res.status).toBe(404);
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalled();
	});

	it("deletes track row and object and returns 204", async () => {
		const key = `tracks/${AUTH_USER.id}/${TRACK_ID}.mp3`;
		mockDeleteTrackForUser.mockResolvedValue({
			id: TRACK_ID,
			r2ObjectKey: key,
		});
		const res = await DELETE(
			new NextRequest(`http://localhost:3000/api/tracks/${TRACK_ID}`, {
				method: "DELETE",
			}),
			{ params: Promise.resolve({ trackId: TRACK_ID }) },
		);
		expect(res.status).toBe(204);
		expect(mockDeleteTrackForUser).toHaveBeenCalledWith(AUTH_USER.id, TRACK_ID);
		expect(mockDeleteTrackObjectBestEffort).toHaveBeenCalledWith(key);
	});
});
