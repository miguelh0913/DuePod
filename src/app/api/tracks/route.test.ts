import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";

const mockGetCurrentUser = vi.fn();
const mockListReadyTracksForUser = vi.fn();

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
	listReadyTracksForUser: (...args: unknown[]) =>
		mockListReadyTracksForUser(...args),
}));

import { GET } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};

describe("GET /api/tracks", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 when unauthenticated", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());
		const res = await GET();
		expect(res.status).toBe(401);
	});

	it("returns user-scoped tracks with no-store", async () => {
		const sample = [
			{
				id: "22222222-2222-4222-8222-222222222222",
				title: "Study Mix",
				artist: "DJ Finals",
				originalFilename: "study.mp3",
				fileSizeBytes: 12345,
				status: "ready",
				streamUrl: "/api/tracks/22222222-2222-4222-8222-222222222222/stream",
				createdAt: "2026-12-26T00:00:00.000Z",
			},
		];
		mockListReadyTracksForUser.mockResolvedValue(sample);
		const res = await GET();
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(await res.json()).toEqual({ tracks: sample });
		expect(mockListReadyTracksForUser).toHaveBeenCalledWith(AUTH_USER.id);
	});
});
