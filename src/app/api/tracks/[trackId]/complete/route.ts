import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	internalErrorResponse,
	jsonNoStore,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
	copyTrackToVerifiedObject,
	deleteTrackObjectBestEffort,
	generateVerifiedTrackObjectKey,
	inspectTrackObject,
	readTrackRangeBytes,
	TrackObjectNotFoundError,
	TrackPreconditionFailedError,
	TrackRangeReadError,
	TrackTooLargeError,
} from "@/lib/storage/r2";
import {
	getId3v2AudioOffset,
	hasMp3Signature,
	hasMpegLayer3FrameSync,
} from "@/lib/tracks/mp3";
import {
	failTrack,
	getTrackRowForUser,
	markTrackReady,
	toTrackDTO,
} from "@/lib/tracks/repository";
import {
	MAX_TRACK_SIZE_BYTES,
	trackIdParamSchema,
} from "@/lib/tracks/validation";

interface TrackCompleteRouteContext {
	params: Promise<{ trackId: string }>;
}

export async function POST(
	request: NextRequest,
	context: TrackCompleteRouteContext,
) {
	const originError = verifySameOrigin(request);
	if (originError) {
		return originError;
	}

	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse(
			"POST /api/tracks/[trackId]/complete auth",
			error,
			{ noStore: true },
		);
	}

	const rateLimitResponse = await enforceRateLimit("userWrite", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	const rawParams = await context.params;
	const parsedParams = trackIdParamSchema.safeParse(rawParams);
	if (!parsedParams.success) {
		return jsonNoStore(
			{
				error: "Invalid track id.",
				issues: parsedParams.error.issues,
			},
			{ status: 400 },
		);
	}

	let currentTrackKey: string | null = null;
	let copiedVerifiedKey: string | null = null;
	try {
		const track = await getTrackRowForUser(user.id, parsedParams.data.trackId);
		if (!track) {
			return jsonNoStore({ error: "Track not found." }, { status: 404 });
		}
		currentTrackKey = track.r2ObjectKey;

		if (track.status === "ready") {
			return jsonNoStore({ track: toTrackDTO(track) }, { status: 200 });
		}

		if (track.status === "failed") {
			return jsonNoStore(
				{ error: "Track upload previously failed." },
				{ status: 409 },
			);
		}

		const { sizeBytes, headerBytes, etag } = await inspectTrackObject(
			track.r2ObjectKey,
			MAX_TRACK_SIZE_BYTES,
		);
		if (headerBytes.byteLength !== Math.min(sizeBytes, 4096)) {
			throw new TrackRangeReadError();
		}

		let isValidMp3 = hasMp3Signature(headerBytes);
		if (!isValidMp3) {
			const id3Offset = getId3v2AudioOffset(headerBytes);
			if (
				id3Offset !== null &&
				id3Offset + 4096 > headerBytes.byteLength &&
				id3Offset < sizeBytes
			) {
				const fetchStart = Math.max(id3Offset, headerBytes.byteLength - 3);
				const fetchLength = Math.min(
					4096,
					id3Offset + 4096 - fetchStart,
					sizeBytes - fetchStart,
				);
				if (fetchLength >= 4) {
					const audioSlice = await readTrackRangeBytes(
						track.r2ObjectKey,
						fetchStart,
						fetchLength,
						undefined,
						etag,
					);
					if (audioSlice.byteLength !== fetchLength) {
						throw new TrackRangeReadError();
					}
					isValidMp3 = hasMpegLayer3FrameSync(audioSlice, 0);
				}
			}
		}

		if (!isValidMp3) {
			const failed = await failTrack(user.id, track.id);
			if (failed) {
				await deleteTrackObjectBestEffort(track.r2ObjectKey);
			}
			return jsonNoStore(
				{
					error:
						"Uploaded file is not a valid MP3 audio file (missing valid MPEG Layer III audio frame).",
				},
				{ status: 400 },
			);
		}

		const verifiedKey = generateVerifiedTrackObjectKey(user.id);
		await copyTrackToVerifiedObject(
			track.r2ObjectKey,
			verifiedKey,
			undefined,
			etag,
		);
		copiedVerifiedKey = verifiedKey;

		const updated = await markTrackReady(
			user.id,
			track.id,
			sizeBytes,
			undefined,
			verifiedKey,
		);
		if (!updated) {
			const latest = await getTrackRowForUser(user.id, track.id);
			if (latest?.r2ObjectKey !== verifiedKey) {
				await deleteTrackObjectBestEffort(verifiedKey);
			}
			copiedVerifiedKey = null;
			if (latest?.status === "ready") {
				if (latest.r2ObjectKey !== track.r2ObjectKey) {
					await deleteTrackObjectBestEffort(track.r2ObjectKey);
				}
				return jsonNoStore({ track: toTrackDTO(latest) }, { status: 200 });
			}
			return jsonNoStore(
				{ error: "Track could not be finalized." },
				{ status: 409 },
			);
		}

		copiedVerifiedKey = null;
		if (updated.r2ObjectKey !== track.r2ObjectKey) {
			await deleteTrackObjectBestEffort(track.r2ObjectKey);
		}
		return jsonNoStore({ track: toTrackDTO(updated) }, { status: 200 });
	} catch (error) {
		if (copiedVerifiedKey) {
			try {
				const latest = await getTrackRowForUser(
					user.id,
					parsedParams.data.trackId,
				);
				if (latest?.r2ObjectKey !== copiedVerifiedKey) {
					await deleteTrackObjectBestEffort(copiedVerifiedKey);
				}
			} catch {
				// Leave object rather than risking deletion of a committed row when DB is unreachable.
			}
		}
		if (error instanceof TrackObjectNotFoundError) {
			return jsonNoStore(
				{ error: "Uploaded MP3 object was not found." },
				{ status: 404 },
			);
		}
		if (error instanceof TrackPreconditionFailedError) {
			return jsonNoStore({ error: error.message }, { status: 409 });
		}
		if (error instanceof TrackTooLargeError) {
			if (currentTrackKey) {
				const failed = await failTrack(
					user.id,
					parsedParams.data.trackId,
				).catch(() => null);
				if (failed) {
					await deleteTrackObjectBestEffort(currentTrackKey);
				}
			}
			return jsonNoStore({ error: error.message }, { status: 400 });
		}
		return internalErrorResponse("POST /api/tracks/[trackId]/complete", error, {
			noStore: true,
		});
	}
}
