import { z } from "zod";

export const MAX_TRACK_SIZE_BYTES = 15 * 1024 * 1024;
export const MAX_TRACKS_PER_USER = 20;
export const TRACK_PRESIGN_EXPIRES_IN_SECONDS = 300;
export const TRACK_STREAM_EXPIRES_IN_SECONDS = 3600;
export const TRACK_TITLE_MAX_LENGTH = 120;
export const TRACK_ARTIST_MAX_LENGTH = 80;

export const trackStatusSchema = z.enum(["pending_upload", "ready", "failed"]);

function stripControlChars(value: string): string {
	return Array.from(value)
		.filter((char) => {
			const code = char.charCodeAt(0);
			return code >= 0x20 && code !== 0x7f;
		})
		.join("")
		.trim();
}

export function sanitizeTrackFilename(raw: string): string {
	const basename = raw.split(/[/\\]/).pop() ?? "";
	const cleaned = stripControlChars(basename);
	if (cleaned.length === 0) {
		return "track.mp3";
	}
	return cleaned.slice(0, 200);
}

export function deriveTitleFromFilename(filename: string): string {
	const safe = sanitizeTrackFilename(filename);
	const withoutExt = safe
		.replace(/\.mp3$/i, "")
		.replace(/[_]+/g, " ")
		.trim();
	const result = withoutExt.length > 0 ? withoutExt : "Untitled Track";
	return result.slice(0, TRACK_TITLE_MAX_LENGTH);
}

export function sanitizeTrackTitle(raw: string | undefined, filename: string) {
	if (!raw) {
		return deriveTitleFromFilename(filename);
	}
	const cleaned = stripControlChars(raw);
	return cleaned.length > 0
		? cleaned.slice(0, TRACK_TITLE_MAX_LENGTH)
		: deriveTitleFromFilename(filename);
}

export function sanitizeTrackArtist(
	raw: string | null | undefined,
): string | null {
	if (!raw) {
		return null;
	}
	const cleaned = stripControlChars(raw);
	return cleaned.length > 0 ? cleaned.slice(0, TRACK_ARTIST_MAX_LENGTH) : null;
}

export const presignTrackUploadSchema = z.strictObject({
	filename: z
		.string()
		.trim()
		.min(1, "Filename is required.")
		.max(255, "Filename must be 255 characters or fewer."),
	title: z
		.string()
		.trim()
		.max(
			TRACK_TITLE_MAX_LENGTH,
			`Title must be ${TRACK_TITLE_MAX_LENGTH} characters or fewer.`,
		)
		.optional(),
	artist: z
		.string()
		.trim()
		.max(
			TRACK_ARTIST_MAX_LENGTH,
			`Artist must be ${TRACK_ARTIST_MAX_LENGTH} characters or fewer.`,
		)
		.nullable()
		.optional(),
	contentType: z.literal("audio/mpeg", {
		message: "Only audio/mpeg (.mp3) uploads are allowed.",
	}),
	sizeBytes: z
		.number()
		.int("sizeBytes must be an integer.")
		.positive("sizeBytes must be greater than 0.")
		.max(
			MAX_TRACK_SIZE_BYTES,
			`File size must be ${MAX_TRACK_SIZE_BYTES} bytes (15 MB) or fewer.`,
		),
});

export const trackIdParamSchema = z.object({
	trackId: z.uuid("trackId must be a valid UUID."),
});

export const updateTrackSchema = z
	.strictObject({
		title: z
			.string()
			.trim()
			.min(1, "Title is required.")
			.max(
				TRACK_TITLE_MAX_LENGTH,
				`Title must be ${TRACK_TITLE_MAX_LENGTH} characters or fewer.`,
			)
			.optional(),
		artist: z
			.string()
			.trim()
			.max(
				TRACK_ARTIST_MAX_LENGTH,
				`Artist must be ${TRACK_ARTIST_MAX_LENGTH} characters or fewer.`,
			)
			.nullable()
			.optional(),
	})
	.refine((value) => value.title !== undefined || value.artist !== undefined, {
		message: "Provide at least one field to update.",
	});

export type UpdateTrackInput = z.infer<typeof updateTrackSchema>;
export type TrackStatus = z.infer<typeof trackStatusSchema>;
export type PresignTrackUploadInput = z.infer<typeof presignTrackUploadSchema>;

export interface TrackDTO {
	id: string;
	title: string;
	artist: string | null;
	originalFilename: string;
	fileSizeBytes: number;
	status: TrackStatus;
	streamUrl: string;
	createdAt: string;
}

export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) {
		return "0 B";
	}
	if (bytes < 1024) {
		return `${Math.round(bytes)} B`;
	}
	if (bytes < 1024 * 1024) {
		return `${(bytes / 1024).toFixed(1)} KB`;
	}
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatPlaybackTime(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) {
		return "00:00";
	}
	const whole = Math.floor(seconds);
	const mins = Math.floor(whole / 60);
	const secs = whole % 60;
	return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
