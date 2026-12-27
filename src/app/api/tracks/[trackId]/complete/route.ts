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
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
	deleteTrackObjectBestEffort,
	inspectTrackObject,
	TrackObjectNotFoundError,
	TrackTooLargeError,
} from "@/lib/storage/r2";
import { hasMp3Signature } from "@/lib/tracks/mp3";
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
	_request: NextRequest,
	context: TrackCompleteRouteContext,
) {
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

		if (!hasMp3Signature(headerBytes)) {
			await failTrack(user.id, track.id);
			await deleteTrackObjectBestEffort(track.r2ObjectKey);
			return jsonNoStore(
				{
					error:
						"Uploaded file is not a valid MP3 audio file (missing ID3 or MPEG Layer III header).",
				},
				{ status: 400 },
			);
		}

		const updated = await markTrackReady(user.id, track.id, sizeBytes);
		if (!updated) {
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
