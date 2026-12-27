import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";

const mockGetCurrentUser = vi.fn();
const mockUpdateTrackMetadataForUser = vi.fn();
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
	updateTrackMetadataForUser: (...args: unknown[]) =>
		mockUpdateTrackMetadataForUser(...args),
	deleteTrackForUser: (...args: unknown[]) => mockDeleteTrackForUser(...args),
	toTrackDTO: (t: Record<string, unknown>) => ({
		id: t.id,
		title: t.title,
		artist: t.artist,
		originalFilename: t.originalFilename,
		fileSizeBytes: t.fileSizeBytes,
		status: t.status,
		streamUrl: `/api/tracks/${String(t.id)}/stream`,
		createdAt:
			t.createdAt instanceof Date
				? t.createdAt.toISOString()
				: String(t.createdAt),
	}),
}));

vi.mock("@/lib/storage/r2", () => ({
	deleteTrackObjectBestEffort: (...args: unknown[]) =>
		mockDeleteTrackObjectBestEffort(...args),
}));

import { DELETE, PATCH } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "aero-glass" as const, scanlines: false },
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

describe("PATCH /api/tracks/[trackId]", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 400 on empty update payload", async () => {
		const res = await PATCH(
			new NextRequest(`http://localhost:3000/api/tracks/${TRACK_ID}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({}),
			}),
			{ params: Promise.resolve({ trackId: TRACK_ID }) },
		);
		expect(res.status).toBe(400);
		expect(mockUpdateTrackMetadataForUser).not.toHaveBeenCalled();
	});

	it("returns 404 when track is missing or cross-user", async () => {
		mockUpdateTrackMetadataForUser.mockResolvedValue(null);
		const res = await PATCH(
			new NextRequest(`http://localhost:3000/api/tracks/${TRACK_ID}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title: "New Name" }),
			}),
			{ params: Promise.resolve({ trackId: TRACK_ID }) },
		);
		expect(res.status).toBe(404);
	});

	it("updates track metadata and returns 200", async () => {
		const createdAt = new Date("2026-12-27T00:00:00.000Z");
		mockUpdateTrackMetadataForUser.mockResolvedValue({
			id: TRACK_ID,
			r2ObjectKey: `tracks/${AUTH_USER.id}/${TRACK_ID}.mp3`,
			title: "Helena",
			artist: "MCR",
			originalFilename: "helena.mp3",
			fileSizeBytes: 2048,
			status: "ready",
			createdAt,
		});
		const res = await PATCH(
			new NextRequest(`http://localhost:3000/api/tracks/${TRACK_ID}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title: "Helena", artist: "MCR" }),
			}),
			{ params: Promise.resolve({ trackId: TRACK_ID }) },
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			track: {
				id: TRACK_ID,
				title: "Helena",
				artist: "MCR",
				originalFilename: "helena.mp3",
				fileSizeBytes: 2048,
				status: "ready",
				streamUrl: `/api/tracks/${TRACK_ID}/stream`,
				createdAt: createdAt.toISOString(),
			},
		});
	});
});
