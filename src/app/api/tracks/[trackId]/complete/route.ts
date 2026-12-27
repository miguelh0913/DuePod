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
	deleteTrackObjectBestEffort,
	generateVerifiedTrackObjectKey,
	inspectTrackObject,
	promoteVerifiedTrackObject,
	readTrackRangeBytes,
	TrackObjectNotFoundError,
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

	try {
		const track = await getTrackRowForUser(user.id, parsedParams.data.trackId);
		if (!track) {
			return jsonNoStore({ error: "Track not found." }, { status: 404 });
		}

		if (track.status === "ready") {
			return jsonNoStore({ track: toTrackDTO(track) }, { status: 200 });
		}

		if (track.status === "failed") {
			return jsonNoStore(
				{ error: "Track upload previously failed." },
				{ status: 409 },
			);
		}

		const { sizeBytes, headerBytes } = await inspectTrackObject(
			track.r2ObjectKey,
			MAX_TRACK_SIZE_BYTES,
		);

		let isValidMp3 = hasMp3Signature(headerBytes);
		if (!isValidMp3) {
			// Legitimate MP3s may carry large ID3v2 tags (e.g. embedded album art) beyond the first 4 KB.
			const id3Offset = getId3v2AudioOffset(headerBytes);
			if (
				id3Offset !== null &&
				id3Offset >= headerBytes.byteLength &&
				id3Offset < sizeBytes
			) {
				const audioSlice = await readTrackRangeBytes(
					track.r2ObjectKey,
					id3Offset,
					4096,
				);
				isValidMp3 = hasMpegLayer3FrameSync(audioSlice, 0);
			}
		}

		if (!isValidMp3) {
			await failTrack(user.id, track.id);
			await deleteTrackObjectBestEffort(track.r2ObjectKey);
			return jsonNoStore(
				{
					error:
						"Uploaded file is not a valid MP3 audio file (missing ID3 and MPEG Layer III frame header).",
				},
				{ status: 400 },
			);
		}

		// Promote verified object to an immutable key so the presigned PUT URL can never overwrite it.
		const verifiedKey = generateVerifiedTrackObjectKey(user.id, track.id);
		await promoteVerifiedTrackObject(track.r2ObjectKey, verifiedKey);

		const updated = await markTrackReady(
			user.id,
			track.id,
			sizeBytes,
			undefined,
			verifiedKey,
		);
		if (!updated) {
			await deleteTrackObjectBestEffort(verifiedKey);
			return jsonNoStore(
				{ error: "Track could not be finalized." },
				{ status: 409 },
			);
		}

		return jsonNoStore({ track: toTrackDTO(updated) }, { status: 200 });
	} catch (error) {
		if (error instanceof TrackObjectNotFoundError) {
			return jsonNoStore(
				{ error: "Uploaded MP3 object was not found." },
				{ status: 404 },
			);
		}
		if (error instanceof TrackTooLargeError) {
			return jsonNoStore({ error: error.message }, { status: 400 });
		}
		return internalErrorResponse("POST /api/tracks/[trackId]/complete", error, {
			noStore: true,
		});
	}
}
