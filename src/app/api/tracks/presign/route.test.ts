import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import { TrackLimitExceededError } from "@/lib/tracks/repository";

const mockGetCurrentUser = vi.fn();
const mockCreateTrackWithQuota = vi.fn();
const mockFailTrack = vi.fn();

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

vi.mock("@/lib/tracks/repository", async () => {
	const actual = await vi.importActual<
		typeof import("@/lib/tracks/repository")
	>("@/lib/tracks/repository");
	return {
		...actual,
		createTrackWithQuota: (...args: unknown[]) =>
			mockCreateTrackWithQuota(...args),
		failTrack: (...args: unknown[]) => mockFailTrack(...args),
	};
});

import { POST } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};

describe("POST /api/tracks/presign", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 when unauthenticated", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());
		const req = new NextRequest("http://localhost:3000/api/tracks/presign", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{}",
		});
		const res = await POST(req);
		expect(res.status).toBe(401);
	});

	it("returns 400 on invalid content type or oversized file", async () => {
		const req = new NextRequest("http://localhost:3000/api/tracks/presign", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				filename: "bad.wav",
				contentType: "audio/wav",
				sizeBytes: 2048,
			}),
		});
		const res = await POST(req);
		expect(res.status).toBe(400);
		expect(mockCreateTrackWithQuota).not.toHaveBeenCalled();
	});

	it("returns 409 when user hits max track cap", async () => {
		mockCreateTrackWithQuota.mockRejectedValue(new TrackLimitExceededError());
		const req = new NextRequest("http://localhost:3000/api/tracks/presign", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				filename: "song.mp3",
				contentType: "audio/mpeg",
				sizeBytes: 4096,
			}),
		});
		const res = await POST(req);
		expect(res.status).toBe(409);
	});

	it("creates pending track and returns local upload URL in dev/test", async () => {
		const trackId = "22222222-2222-4222-8222-222222222222";
		mockCreateTrackWithQuota.mockResolvedValue({
			id: trackId,
			status: "pending_upload",
			fileSizeBytes: 4096,
		});
		const req = new NextRequest("http://localhost:3000/api/tracks/presign", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				filename: "emo_anthem.mp3",
				title: "Emo Anthem",
				artist: "Dashboard",
				contentType: "audio/mpeg",
				sizeBytes: 4096,
			}),
		});
		const res = await POST(req);
		const body = await res.json();
		expect(res.status).toBe(201);
		expect(body.trackId).toBe(trackId);
		expect(body.uploadUrl).toBe(`/api/tracks/${trackId}/upload`);
		expect(body.requiredHeaders).toEqual({ "Content-Type": "audio/mpeg" });
	});
});
