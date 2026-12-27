import { describe, expect, it } from "vitest";
import {
	deriveTitleFromFilename,
	formatBytes,
	formatPlaybackTime,
	MAX_TRACK_SIZE_BYTES,
	presignTrackUploadSchema,
	sanitizeTrackFilename,
} from "./validation";

describe("track validation helpers", () => {
	it("accepts valid MP3 upload metadata", () => {
		const parsed = presignTrackUploadSchema.safeParse({
			filename: "black_parade.mp3",
			title: "Black Parade",
			artist: "MCR",
			contentType: "audio/mpeg",
			sizeBytes: 1024 * 500,
		});
		expect(parsed.success).toBe(true);
	});

	it("rejects non-mp3 content types, oversized files, and extra fields", () => {
		expect(
			presignTrackUploadSchema.safeParse({
				filename: "song.wav",
				contentType: "audio/wav",
				sizeBytes: 1024,
			}).success,
		).toBe(false);

		expect(
			presignTrackUploadSchema.safeParse({
				filename: "huge.mp3",
				contentType: "audio/mpeg",
				sizeBytes: MAX_TRACK_SIZE_BYTES + 1,
			}).success,
		).toBe(false);

		expect(
			presignTrackUploadSchema.safeParse({
				filename: "song.mp3",
				contentType: "audio/mpeg",
				sizeBytes: 1024,
				userId: "evil",
			}).success,
		).toBe(false);
	});

	it("sanitizes filenames and formats sizes/playback times", () => {
		expect(sanitizeTrackFilename("../../bad\x00/cool_song.mp3")).toBe(
			"cool_song.mp3",
		);
		expect(deriveTitleFromFilename("late_night_study.mp3")).toBe(
			"late night study",
		);
		expect(formatBytes(512)).toBe("512 B");
		expect(formatBytes(2048)).toBe("2.0 KB");
		expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
		expect(formatPlaybackTime(0)).toBe("00:00");
		expect(formatPlaybackTime(125)).toBe("02:05");
	});
});
