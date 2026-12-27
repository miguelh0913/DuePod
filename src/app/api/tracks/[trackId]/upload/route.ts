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
import { isLocalStorageEnabled, writeLocalTrackBytes } from "@/lib/storage/r2";
import { InvalidMp3Error, verifyMp3Bytes } from "@/lib/tracks/mp3";
import {
	getTrackRowForUser,
	markTrackReady,
	toTrackDTO,
} from "@/lib/tracks/repository";
import {
	MAX_TRACK_SIZE_BYTES,
	trackIdParamSchema,
} from "@/lib/tracks/validation";

interface TrackUploadRouteContext {
	params: Promise<{ trackId: string }>;
}

function isMp3ContentType(headerValue: string | null): boolean {
	if (!headerValue) {
		return false;
	}
	const mediaType = headerValue.split(";", 1)[0]?.trim().toLowerCase();
	return mediaType === "audio/mpeg" || mediaType === "audio/mp3";
}

async function readRequestBytesBounded(
	request: NextRequest,
	maxBytes: number,
): Promise<Uint8Array> {
	if (!request.body) {
		return new Uint8Array(0);
	}

	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				throw new InvalidMp3Error(
					`Uploaded MP3 exceeds the ${maxBytes}-byte size limit.`,
				);
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}

	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
}

export async function PUT(
	request: NextRequest,
	context: TrackUploadRouteContext,
) {
	if (!isLocalStorageEnabled()) {
		return jsonNoStore({ error: "Not found." }, { status: 404 });
	}

	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse(
			"PUT /api/tracks/[trackId]/upload auth",
			error,
			{ noStore: true },
		);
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

	if (!isMp3ContentType(request.headers.get("content-type"))) {
		return jsonNoStore(
			{ error: "Content-Type must be audio/mpeg." },
			{ status: 400 },
		);
	}

	const declaredLengthHeader = request.headers.get("content-length");
	if (declaredLengthHeader) {
		const declaredLength = Number(declaredLengthHeader);
		if (
			Number.isFinite(declaredLength) &&
			declaredLength > MAX_TRACK_SIZE_BYTES
		) {
			return jsonNoStore(
				{
					error: `Uploaded MP3 exceeds the ${MAX_TRACK_SIZE_BYTES}-byte size limit.`,
				},
				{ status: 400 },
			);
		}
	}

	let track: Awaited<ReturnType<typeof getTrackRowForUser>>;
	try {
		track = await getTrackRowForUser(user.id, parsedParams.data.trackId);
	} catch (error) {
		return internalErrorResponse("PUT /api/tracks/[trackId]/upload", error, {
			noStore: true,
		});
	}

	if (!track) {
		return jsonNoStore({ error: "Track not found." }, { status: 404 });
	}

	if (track.status !== "pending_upload") {
		return jsonNoStore(
			{ error: "Track is no longer accepting uploads." },
			{ status: 409 },
		);
	}

	let bytes: Uint8Array;
	try {
		bytes = await readRequestBytesBounded(request, MAX_TRACK_SIZE_BYTES);
		verifyMp3Bytes(bytes, MAX_TRACK_SIZE_BYTES);
	} catch (error) {
		if (error instanceof InvalidMp3Error) {
			return jsonNoStore({ error: error.message }, { status: 400 });
		}
		return internalErrorResponse("PUT /api/tracks/[trackId]/upload", error, {
			noStore: true,
		});
	}

	try {
		await writeLocalTrackBytes(track.r2ObjectKey, bytes);
		const updated = await markTrackReady(user.id, track.id, bytes.byteLength);
		if (!updated) {
			return jsonNoStore(
				{ error: "Track is no longer accepting uploads." },
				{ status: 409 },
			);
		}
		return jsonNoStore({ track: toTrackDTO(updated) }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("PUT /api/tracks/[trackId]/upload", error, {
			noStore: true,
		});
	}
}
