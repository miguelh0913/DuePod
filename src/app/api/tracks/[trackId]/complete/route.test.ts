import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import {
	TrackPreconditionFailedError,
	TrackTooLargeError,
} from "@/lib/storage/r2";

const mockGetCurrentUser = vi.fn();
const mockGetTrackRowForUser = vi.fn();
const mockMarkTrackReady = vi.fn();
const mockFailTrack = vi.fn();
const mockInspectTrackObject = vi.fn();
const mockReadTrackRangeBytes = vi.fn();
const mockCopyTrackToVerifiedObject = vi.fn();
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

vi.mock("@/lib/tracks/repository", async () => {
	const actual = await vi.importActual<
		typeof import("@/lib/tracks/repository")
	>("@/lib/tracks/repository");
	return {
		...actual,
		getTrackRowForUser: (...args: unknown[]) => mockGetTrackRowForUser(...args),
		markTrackReady: (...args: unknown[]) => mockMarkTrackReady(...args),
		failTrack: (...args: unknown[]) => mockFailTrack(...args),
	};
});

vi.mock("@/lib/storage/r2", async () => {
	const actual =
		await vi.importActual<typeof import("@/lib/storage/r2")>(
			"@/lib/storage/r2",
		);
	return {
		...actual,
		inspectTrackObject: (...args: unknown[]) => mockInspectTrackObject(...args),
		readTrackRangeBytes: (...args: unknown[]) =>
			mockReadTrackRangeBytes(...args),
		copyTrackToVerifiedObject: (...args: unknown[]) =>
			mockCopyTrackToVerifiedObject(...args),
		deleteTrackObjectBestEffort: (...args: unknown[]) =>
			mockDeleteTrackObjectBestEffort(...args),
	};
});

import { POST } from "./route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const TRACK_ID = "22222222-2222-4222-8222-222222222222";
const STAGING_KEY = `tracks/${USER_ID}/33333333-3333-4333-8333-333333333333.mp3`;
const VERIFIED_KEY = `tracks/${USER_ID}/verified/${TRACK_ID}.mp3`;
const NOW = new Date("2026-12-27T00:00:00.000Z");

const PENDING_TRACK = {
	id: TRACK_ID,
	r2ObjectKey: STAGING_KEY,
	title: "Test Track",
	artist: null,
	originalFilename: "test.mp3",
	fileSizeBytes: 5000,
	status: "pending_upload" as const,
	createdAt: NOW,
};

const VALID_FRAME = new Uint8Array(4096);
VALID_FRAME.set([0xff, 0xfb, 0x90, 0x64, 0x00, 0x00]);

function makeCtx(trackId = TRACK_ID) {
	return { params: Promise.resolve({ trackId }) };
}

function makeReq(headers: Record<string, string> = {}) {
	return new NextRequest(`https://duepod.fyi/api/tracks/${TRACK_ID}/complete`, {
		method: "POST",
		headers,
	});
}

describe("POST /api/tracks/[trackId]/complete", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue({
			id: USER_ID,
			email: "student@mit.edu",
			username: "student_a1b2",
		});
		mockGetTrackRowForUser.mockResolvedValue(PENDING_TRACK);
		mockCopyTrackToVerifiedObject.mockResolvedValue(undefined);
		mockDeleteTrackObjectBestEffort.mockResolvedValue(undefined);
		mockFailTrack.mockResolvedValue(null);
		mockMarkTrackReady.mockResolvedValue({
			...PENDING_TRACK,
			r2ObjectKey: VERIFIED_KEY,
			status: "ready",
		});
	});

	it("blocks cross-site CSRF requests with 403", async () => {
		const res = await POST(
			makeReq({ "sec-fetch-site": "cross-site" }),
			makeCtx(),
		);
		expect(res.status).toBe(403);
	});

	it("returns 401 when unauthenticated", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());
		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(401);
	});

	it("copies staging object with ETag to a fresh verified key and deletes staging ONLY after DB commit", async () => {
		const callOrder: string[] = [];
		let copiedDest = "";
		mockInspectTrackObject.mockResolvedValue({
			sizeBytes: 5000,
			headerBytes: VALID_FRAME,
			etag: '"etag-123"',
		});
		mockCopyTrackToVerifiedObject.mockImplementation(
			async (_src: string, dest: string) => {
				copiedDest = dest;
				callOrder.push("copy");
			},
		);
		mockMarkTrackReady.mockImplementation(async () => {
			callOrder.push("db-ready");
			return { ...PENDING_TRACK, r2ObjectKey: copiedDest, status: "ready" };
		});
		mockDeleteTrackObjectBestEffort.mockImplementation(async () => {
			callOrder.push("delete-staging");
		});

		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(200);
		expect(copiedDest).toMatch(
			new RegExp(`^tracks/${USER_ID}/verified/[0-9a-f-]{36}\\.mp3$`),
		);
		expect(mockCopyTrackToVerifiedObject).toHaveBeenCalledWith(
			STAGING_KEY,
			copiedDest,
			undefined,
			'"etag-123"',
		);
		expect(callOrder).toEqual(["copy", "db-ready", "delete-staging"]);
	});

	it("deletes losing verified copy without touching winner when a racing /complete committed ready", async () => {
		let losingKey = "";
		mockInspectTrackObject.mockResolvedValue({
			sizeBytes: 6000,
			headerBytes: VALID_FRAME,
			etag: '"etag-2"',
		});
		mockCopyTrackToVerifiedObject.mockImplementation(
			async (_src: string, dest: string) => {
				losingKey = dest;
			},
		);
		mockMarkTrackReady.mockResolvedValue(null);
		mockGetTrackRowForUser
			.mockResolvedValueOnce(PENDING_TRACK)
			.mockResolvedValueOnce({
				...PENDING_TRACK,
				r2ObjectKey: VERIFIED_KEY,
				status: "ready",
			});

		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(200);
		expect(mockDeleteTrackObjectBestEffort).toHaveBeenCalledWith(losingKey);
		expect(mockDeleteTrackObjectBestEffort).toHaveBeenCalledWith(STAGING_KEY);
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalledWith(
			VERIFIED_KEY,
		);
	});

	it("cleans up unreferenced verified copy and returns 409 when track is not ready after failed transition", async () => {
		let copiedKey = "";
		mockInspectTrackObject.mockResolvedValue({
			sizeBytes: 5000,
			headerBytes: VALID_FRAME,
			etag: '"etag-123"',
		});
		mockCopyTrackToVerifiedObject.mockImplementation(
			async (_src: string, dest: string) => {
				copiedKey = dest;
			},
		);
		mockMarkTrackReady.mockResolvedValue(null);
		mockGetTrackRowForUser
			.mockResolvedValueOnce(PENDING_TRACK)
			.mockResolvedValueOnce({ ...PENDING_TRACK, status: "failed" });

		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(409);
		expect(mockDeleteTrackObjectBestEffort).toHaveBeenCalledWith(copiedKey);
	});

	it("checks frame sync after ID3v2 tag starting past 4 KB using ETag", async () => {
		const id3Header = new Uint8Array(4096);
		id3Header.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x40, 0x00]); // size = 8192
		mockInspectTrackObject.mockResolvedValue({
			sizeBytes: 12000,
			headerBytes: id3Header,
			etag: '"etag-art"',
		});
		const expectedSlice = new Uint8Array(3798);
		expectedSlice.set([0xff, 0xfb, 0x90, 0x64]);
		mockReadTrackRangeBytes.mockResolvedValue(expectedSlice);

		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(200);
		expect(mockReadTrackRangeBytes).toHaveBeenCalledWith(
			STAGING_KEY,
			8202,
			3798,
			undefined,
			'"etag-art"',
		);
	});

	it("rejects bare ID3 header without MPEG frame sync and only cleans up staging if failTrack transitioned it", async () => {
		const fakeId3 = new Uint8Array([
			0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x3c, 0x68,
			0x74, 0x6d, 0x6c, 0x3e,
		]);
		mockInspectTrackObject.mockResolvedValue({
			sizeBytes: fakeId3.byteLength,
			headerBytes: fakeId3,
			etag: '"etag-bad"',
		});
		mockFailTrack.mockResolvedValueOnce({ ...PENDING_TRACK, status: "failed" });

		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(400);
		expect(mockFailTrack).toHaveBeenCalledWith(USER_ID, TRACK_ID);
		expect(mockDeleteTrackObjectBestEffort).toHaveBeenCalledWith(STAGING_KEY);
		expect(mockCopyTrackToVerifiedObject).not.toHaveBeenCalled();
	});

	it("returns 409 without marking ready when object ETag changed during copy (TOCTOU)", async () => {
		mockInspectTrackObject.mockResolvedValue({
			sizeBytes: 5000,
			headerBytes: VALID_FRAME,
			etag: '"etag-1"',
		});
		mockCopyTrackToVerifiedObject.mockRejectedValue(
			new TrackPreconditionFailedError(),
		);
		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(409);
		expect(mockMarkTrackReady).not.toHaveBeenCalled();
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalled();
	});

	it("fails track and deletes object on TrackTooLargeError when transition succeeds", async () => {
		mockInspectTrackObject.mockRejectedValue(new TrackTooLargeError());
		mockFailTrack.mockResolvedValueOnce({ ...PENDING_TRACK, status: "failed" });
		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(400);
		expect(mockFailTrack).toHaveBeenCalledWith(USER_ID, TRACK_ID);
		expect(mockDeleteTrackObjectBestEffort).toHaveBeenCalledWith(STAGING_KEY);
	});

	it("does NOT delete live staging file when local PUT .../upload won the race", async () => {
		let losingKey = "";
		mockInspectTrackObject.mockResolvedValue({
			sizeBytes: 5000,
			headerBytes: VALID_FRAME,
		});
		mockCopyTrackToVerifiedObject.mockImplementation(
			async (_src: string, dest: string) => {
				losingKey = dest;
			},
		);
		mockMarkTrackReady.mockResolvedValue(null);
		mockGetTrackRowForUser
			.mockResolvedValueOnce(PENDING_TRACK)
			.mockResolvedValueOnce({
				...PENDING_TRACK,
				r2ObjectKey: STAGING_KEY,
				status: "ready",
			});

		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(200);
		expect(mockDeleteTrackObjectBestEffort).toHaveBeenCalledWith(losingKey);
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalledWith(
			STAGING_KEY,
		);
	});

	it("cleans up copiedVerifiedKey if markTrackReady throws", async () => {
		let copiedKey = "";
		mockInspectTrackObject.mockResolvedValue({
			sizeBytes: 5000,
			headerBytes: VALID_FRAME,
			etag: '"etag-1"',
		});
		mockCopyTrackToVerifiedObject.mockImplementation(
			async (_src: string, dest: string) => {
				copiedKey = dest;
			},
		);
		mockMarkTrackReady.mockRejectedValueOnce(new Error("DB connection reset"));
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});

		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(500);
		expect(mockDeleteTrackObjectBestEffort).toHaveBeenCalledWith(copiedKey);
		spy.mockRestore();
	});

	it("does NOT delete staging when failTrack returns null on invalid MP3 or TrackTooLargeError", async () => {
		const fakeId3 = new Uint8Array([
			0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x3c, 0x68,
			0x74, 0x6d, 0x6c, 0x3e,
		]);
		mockInspectTrackObject.mockResolvedValueOnce({
			sizeBytes: fakeId3.byteLength,
			headerBytes: fakeId3,
			etag: '"etag-bad"',
		});
		mockFailTrack.mockResolvedValueOnce(null);
		expect((await POST(makeReq(), makeCtx())).status).toBe(400);
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalled();

		mockInspectTrackObject.mockRejectedValueOnce(new TrackTooLargeError());
		mockFailTrack.mockResolvedValueOnce(null);
		expect((await POST(makeReq(), makeCtx())).status).toBe(400);
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalled();
	});

	it("returns 404 on TrackObjectNotFoundError and 409 on TrackPreconditionFailedError during range read", async () => {
		const { TrackObjectNotFoundError } = await import("@/lib/storage/r2");
		mockInspectTrackObject.mockRejectedValueOnce(
			new TrackObjectNotFoundError(),
		);
		expect((await POST(makeReq(), makeCtx())).status).toBe(404);

		const id3Header = new Uint8Array(4096);
		id3Header.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x20, 0x00]); // tag ends at 4106
		mockInspectTrackObject.mockResolvedValueOnce({
			sizeBytes: 12000,
			headerBytes: id3Header,
			etag: '"etag-straddle"',
		});
		mockReadTrackRangeBytes.mockRejectedValueOnce(
			new TrackPreconditionFailedError(),
		);
		expect((await POST(makeReq(), makeCtx())).status).toBe(409);
		expect(mockMarkTrackReady).not.toHaveBeenCalled();
	});

	it("bounds straddling ID3v2 post-header read to id3Offset + 4096", async () => {
		const id3Header = new Uint8Array(4096);
		// Synchsafe 4085 -> id3Offset = 4095 (straddles 4096 boundary)
		id3Header.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x1f, 0x75]);
		mockInspectTrackObject.mockResolvedValueOnce({
			sizeBytes: 20000,
			headerBytes: id3Header,
			etag: '"etag-edge"',
		});
		mockReadTrackRangeBytes.mockResolvedValueOnce(VALID_FRAME);

		expect((await POST(makeReq(), makeCtx())).status).toBe(200);
		expect(mockReadTrackRangeBytes).toHaveBeenCalledWith(
			STAGING_KEY,
			4095,
			4096,
			undefined,
			'"etag-edge"',
		);
	});

	it("returns 500 without deleting copiedVerifiedKey if DB lookup confirms it committed", async () => {
		let copiedKey = "";
		mockInspectTrackObject.mockResolvedValue({
			sizeBytes: 5000,
			headerBytes: VALID_FRAME,
			etag: '"etag-1"',
		});
		mockCopyTrackToVerifiedObject.mockImplementation(
			async (_src: string, dest: string) => {
				copiedKey = dest;
			},
		);
		mockMarkTrackReady.mockRejectedValueOnce(new Error("connection dropped"));
		mockGetTrackRowForUser
			.mockResolvedValueOnce(PENDING_TRACK)
			.mockImplementationOnce(async () => ({
				...PENDING_TRACK,
				r2ObjectKey: copiedKey,
				status: "ready",
			}));
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});

		expect((await POST(makeReq(), makeCtx())).status).toBe(500);
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalledWith(copiedKey);
		spy.mockRestore();
	});

	it("returns 500 without failing track or deleting staging on TrackRangeReadError or truncated read", async () => {
		const { TrackRangeReadError } = await import("@/lib/storage/r2");
		mockInspectTrackObject.mockRejectedValueOnce(new TrackRangeReadError());
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});

		const res = await POST(makeReq(), makeCtx());
		expect(res.status).toBe(500);
		expect(mockFailTrack).not.toHaveBeenCalled();
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalled();

		mockInspectTrackObject.mockResolvedValueOnce({
			sizeBytes: 5000,
			headerBytes: new Uint8Array(12),
			etag: '"etag-short"',
		});
		const shortRes = await POST(makeReq(), makeCtx());
		expect(shortRes.status).toBe(500);
		expect(mockFailTrack).not.toHaveBeenCalled();
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalled();

		const id3Header = new Uint8Array(4096);
		id3Header.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x40, 0x00]);
		mockInspectTrackObject.mockResolvedValueOnce({
			sizeBytes: 12000,
			headerBytes: id3Header,
			etag: '"etag-short-range"',
		});
		mockReadTrackRangeBytes.mockResolvedValueOnce(new Uint8Array(16));
		const shortRangeRes = await POST(makeReq(), makeCtx());
		expect(shortRangeRes.status).toBe(500);
		expect(mockReadTrackRangeBytes).toHaveBeenCalledWith(
			STAGING_KEY,
			8202,
			3798,
			undefined,
			'"etag-short-range"',
		);
		expect(mockFailTrack).not.toHaveBeenCalled();
		expect(mockDeleteTrackObjectBestEffort).not.toHaveBeenCalled();
		spy.mockRestore();
	});
});
