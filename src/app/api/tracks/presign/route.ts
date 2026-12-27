import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	internalErrorResponse,
	jsonNoStore,
	readJsonBounded,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
	createPresignedTrackUpload,
	generateTrackObjectKey,
	getR2Config,
	isR2Configured,
} from "@/lib/storage/r2";
import {
	createTrackWithQuota,
	failTrack,
	TrackLimitExceededError,
} from "@/lib/tracks/repository";
import {
	presignTrackUploadSchema,
	sanitizeTrackArtist,
	sanitizeTrackFilename,
	sanitizeTrackTitle,
} from "@/lib/tracks/validation";

export async function POST(request: NextRequest) {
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
		return internalErrorResponse("POST /api/tracks/presign auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("trackUpload", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	const jsonResult = await readJsonBounded(request);
	if (!jsonResult.ok) {
		return jsonResult.response;
	}
	const body = jsonResult.data;

	const parsed = presignTrackUploadSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid track upload metadata.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	let createdTrackId: string | null = null;
	try {
		if (process.env.NODE_ENV === "production" || isR2Configured()) {
			getR2Config();
		}

		const originalFilename = sanitizeTrackFilename(parsed.data.filename);
		const title = sanitizeTrackTitle(parsed.data.title, originalFilename);
		const artist = sanitizeTrackArtist(parsed.data.artist);
		const r2ObjectKey = generateTrackObjectKey(user.id);

		const track = await createTrackWithQuota(user.id, {
			r2ObjectKey,
			title,
			artist,
			originalFilename,
			fileSizeBytes: parsed.data.sizeBytes,
		});
		createdTrackId = track.id;

		const presign = await createPresignedTrackUpload({
			trackId: track.id,
			key: r2ObjectKey,
			sizeBytes: track.fileSizeBytes,
		});

		return jsonNoStore(
			{
				trackId: track.id,
				uploadUrl: presign.uploadUrl,
				requiredHeaders: presign.requiredHeaders,
				expiresInSeconds: presign.expiresInSeconds,
				status: track.status,
			},
			{ status: 201 },
		);
	} catch (error) {
		if (error instanceof TrackLimitExceededError) {
			return jsonNoStore({ error: error.message }, { status: 409 });
		}
		if (createdTrackId) {
			try {
				await failTrack(user.id, createdTrackId);
			} catch (cleanupError) {
				console.error(
					"[POST /api/tracks/presign cleanup] Failed to mark track failed:",
					cleanupError,
				);
			}
		}
		return internalErrorResponse("POST /api/tracks/presign", error, {
			noStore: true,
		});
	}
}
