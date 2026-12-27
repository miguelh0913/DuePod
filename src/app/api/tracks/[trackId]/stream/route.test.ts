import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";

const mockGetCurrentUser = vi.fn();
const mockGetTrackRowForUser = vi.fn();
const mockGetLocalTrackFileInfo = vi.fn();
const mockReadLocalTrackSlice = vi.fn();
const mockCreatePresignedTrackDownloadUrl = vi.fn();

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
	getTrackRowForUser: (...args: unknown[]) => mockGetTrackRowForUser(...args),
}));

vi.mock("@/lib/storage/r2", async () => {
	const actual =
		await vi.importActual<typeof import("@/lib/storage/r2")>(
			"@/lib/storage/r2",
		);
	return {
		...actual,
		isR2Configured: () => false,
		getLocalTrackFileInfo: (...args: unknown[]) =>
			mockGetLocalTrackFileInfo(...args),
		readLocalTrackSlice: (...args: unknown[]) =>
			mockReadLocalTrackSlice(...args),
		createPresignedTrackDownloadUrl: (...args: unknown[]) =>
			mockCreatePresignedTrackDownloadUrl(...args),
	};
});

import { GET } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};
const TRACK_ID = "22222222-2222-4222-8222-222222222222";

describe("GET /api/tracks/[trackId]/stream", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 when unauthenticated", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());
		const res = await GET(
			new NextRequest(`http://localhost:3000/api/tracks/${TRACK_ID}/stream`),
			{ params: Promise.resolve({ trackId: TRACK_ID }) },
		);
		expect(res.status).toBe(401);
	});

	it("returns 404 when track is missing or not ready", async () => {
		mockGetTrackRowForUser.mockResolvedValue(null);
		const res = await GET(
			new NextRequest(`http://localhost:3000/api/tracks/${TRACK_ID}/stream`),
			{ params: Promise.resolve({ trackId: TRACK_ID }) },
		);
		expect(res.status).toBe(404);
	});

	it("serves 206 Partial Content for valid byte ranges in local dev mode", async () => {
		mockGetTrackRowForUser.mockResolvedValue({
			id: TRACK_ID,
			r2ObjectKey: `tracks/${AUTH_USER.id}/${TRACK_ID}.mp3`,
			status: "ready",
		});
		mockGetLocalTrackFileInfo.mockResolvedValue({
			sizeBytes: 100,
			filePath: "/tmp/track.mp3",
		});
		mockReadLocalTrackSlice.mockResolvedValue(new Uint8Array([1, 2, 3, 4]));

		const res = await GET(
			new NextRequest(`http://localhost:3000/api/tracks/${TRACK_ID}/stream`, {
				headers: { Range: "bytes=0-3" },
			}),
			{ params: Promise.resolve({ trackId: TRACK_ID }) },
		);

		expect(res.status).toBe(206);
		expect(res.headers.get("Content-Range")).toBe("bytes 0-3/100");
		expect(res.headers.get("Content-Type")).toBe("audio/mpeg");
		expect(res.headers.get("Accept-Ranges")).toBe("bytes");
		expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(res.headers.get("Cache-Control")).toBe("private, no-store");
	});
});
