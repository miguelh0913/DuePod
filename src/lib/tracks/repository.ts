import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { type Database, getDb } from "@/db";
import { type Track, tracks } from "@/db/schema";
import {
	MAX_TRACKS_PER_USER,
	type TrackDTO,
	type TrackStatus,
} from "./validation";

export class TrackLimitExceededError extends Error {
	constructor() {
		super(
			`Track library is full. Maximum ${MAX_TRACKS_PER_USER} MP3 tracks per account.`,
		);
		this.name = "TrackLimitExceededError";
	}
}

export interface CreateTrackInput {
	r2ObjectKey: string;
	title: string;
	artist: string | null;
	originalFilename: string;
	fileSizeBytes: number;
}

export interface InternalTrack {
	id: string;
	r2ObjectKey: string;
	title: string;
	artist: string | null;
	originalFilename: string;
	fileSizeBytes: number;
	status: TrackStatus;
	createdAt: Date;
}

function mapRowToInternal(row: Omit<Track, "userId">): InternalTrack {
	return {
		id: row.id,
		r2ObjectKey: row.r2ObjectKey,
		title: row.title,
		artist: row.artist ?? null,
		originalFilename: row.originalFilename,
		fileSizeBytes: row.fileSizeBytes,
		status: row.status,
		createdAt: row.createdAt,
	};
}

export function toTrackDTO(track: InternalTrack): TrackDTO {
	return {
		id: track.id,
		title: track.title,
		artist: track.artist,
		originalFilename: track.originalFilename,
		fileSizeBytes: track.fileSizeBytes,
		status: track.status,
		streamUrl: `/api/tracks/${track.id}/stream`,
		createdAt: track.createdAt.toISOString(),
	};
}

const TRACK_COLUMNS = {
	id: tracks.id,
	r2ObjectKey: tracks.r2ObjectKey,
	title: tracks.title,
	artist: tracks.artist,
	originalFilename: tracks.originalFilename,
	fileSizeBytes: tracks.fileSizeBytes,
	status: tracks.status,
	createdAt: tracks.createdAt,
};

export async function createTrackWithQuota(
	userId: string,
	input: CreateTrackInput,
	now: Date = new Date(),
	db?: Database,
): Promise<InternalTrack> {
	const client = db ?? getDb();

	return client.transaction(async (tx) => {
		// Serialize track count checks per user so concurrent uploads cannot bypass the cap.
		await tx.execute(
			sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 1))`,
		);

		const existing = await tx
			.select({ id: tracks.id })
			.from(tracks)
			.where(
				and(
					eq(tracks.userId, userId),
					sql`${tracks.status} IN ('pending_upload', 'ready')`,
				),
			);

		if (existing.length >= MAX_TRACKS_PER_USER) {
			throw new TrackLimitExceededError();
		}

		const [inserted] = await tx
			.insert(tracks)
			.values({
				userId,
				r2ObjectKey: input.r2ObjectKey,
				title: input.title,
				artist: input.artist,
				originalFilename: input.originalFilename,
				fileSizeBytes: input.fileSizeBytes,
				status: "pending_upload",
				createdAt: now,
			})
			.returning(TRACK_COLUMNS);

		if (!inserted) {
			throw new Error("Failed to create track record.");
		}

		return mapRowToInternal(inserted);
	});
}

export async function listReadyTracksForUser(
	userId: string,
	db?: Database,
): Promise<TrackDTO[]> {
	const client = db ?? getDb();
	const rows = await client
		.select(TRACK_COLUMNS)
		.from(tracks)
		.where(and(eq(tracks.userId, userId), eq(tracks.status, "ready")))
		.orderBy(desc(tracks.createdAt));

	return rows.map((row) => toTrackDTO(mapRowToInternal(row)));
}

export async function getTrackRowForUser(
	userId: string,
	trackId: string,
	db?: Database,
): Promise<InternalTrack | null> {
	const client = db ?? getDb();
	const [row] = await client
		.select(TRACK_COLUMNS)
		.from(tracks)
		.where(and(eq(tracks.id, trackId), eq(tracks.userId, userId)))
		.limit(1);

	return row ? mapRowToInternal(row) : null;
}

export async function markTrackReady(
	userId: string,
	trackId: string,
	fileSizeBytes: number,
	db?: Database,
	verifiedObjectKey?: string,
): Promise<InternalTrack | null> {
	const client = db ?? getDb();
	const setValues: {
		status: "ready";
		fileSizeBytes: number;
		r2ObjectKey?: string;
	} = {
		status: "ready",
		fileSizeBytes,
	};
	if (verifiedObjectKey) {
		setValues.r2ObjectKey = verifiedObjectKey;
	}
	const [updated] = await client
		.update(tracks)
		.set(setValues)
		.where(
			and(
				eq(tracks.id, trackId),
				eq(tracks.userId, userId),
				eq(tracks.status, "pending_upload"),
			),
		)
		.returning(TRACK_COLUMNS);

	return updated ? mapRowToInternal(updated) : null;
}

export async function failTrack(
	userId: string,
	trackId: string,
	db?: Database,
): Promise<InternalTrack | null> {
	const client = db ?? getDb();
	const [updated] = await client
		.update(tracks)
		.set({ status: "failed" })
		.where(
			and(
				eq(tracks.id, trackId),
				eq(tracks.userId, userId),
				eq(tracks.status, "pending_upload"),
			),
		)
		.returning(TRACK_COLUMNS);

	return updated ? mapRowToInternal(updated) : null;
}

export async function updateTrackMetadataForUser(
	userId: string,
	trackId: string,
	updates: { title?: string; artist?: string | null },
	db?: Database,
): Promise<InternalTrack | null> {
	const client = db ?? getDb();
	const setValues: Partial<{ title: string; artist: string | null }> = {};
	if (updates.title !== undefined) {
		setValues.title = updates.title;
	}
	if (updates.artist !== undefined) {
		setValues.artist = updates.artist;
	}

	const [updated] = await client
		.update(tracks)
		.set(setValues)
		.where(
			and(
				eq(tracks.id, trackId),
				eq(tracks.userId, userId),
				eq(tracks.status, "ready"),
			),
		)
		.returning(TRACK_COLUMNS);

	return updated ? mapRowToInternal(updated) : null;
}

export async function deleteTrackForUser(
	userId: string,
	trackId: string,
	db?: Database,
): Promise<InternalTrack | null> {
	const client = db ?? getDb();
	const [deleted] = await client
		.delete(tracks)
		.where(and(eq(tracks.id, trackId), eq(tracks.userId, userId)))
		.returning(TRACK_COLUMNS);

	return deleted ? mapRowToInternal(deleted) : null;
}
