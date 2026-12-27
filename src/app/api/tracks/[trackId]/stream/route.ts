import { type NextRequest, NextResponse } from "next/server";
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
	createPresignedTrackDownloadUrl,
	getLocalTrackFileInfo,
	isR2Configured,
	readLocalTrackSlice,
	TrackObjectNotFoundError,
} from "@/lib/storage/r2";
import { getTrackRowForUser } from "@/lib/tracks/repository";
import { trackIdParamSchema } from "@/lib/tracks/validation";

interface TrackStreamRouteContext {
	params: Promise<{ trackId: string }>;
}

function parseSingleByteRange(
	rangeHeader: string | null,
	totalSize: number,
): { start: number; end: number } | "invalid" | null {
	if (!rangeHeader) {
		return null;
	}
	const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
	if (!match) {
		return "invalid";
	}
	const startRaw = match[1] ?? "";
	const endRaw = match[2] ?? "";
	if (!startRaw && !endRaw) {
		return "invalid";
	}

	if (!startRaw) {
		const suffixLength = Number.parseInt(endRaw, 10);
		if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
			return "invalid";
		}
		const start = Math.max(0, totalSize - suffixLength);
		return { start, end: totalSize - 1 };
	}

	const start = Number.parseInt(startRaw, 10);
	const end = endRaw ? Number.parseInt(endRaw, 10) : totalSize - 1;
	if (
		!Number.isFinite(start) ||
		!Number.isFinite(end) ||
		start < 0 ||
		start >= totalSize ||
		end < start
	) {
		return "invalid";
	}
	return { start, end: Math.min(end, totalSize - 1) };
}

export async function GET(
	request: NextRequest,
	context: TrackStreamRouteContext,
) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse(
			"GET /api/tracks/[trackId]/stream auth",
			error,
			{ noStore: true },
		);
	}

	const rateLimitResponse = await enforceRateLimit("trackStream", user.id);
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
		if (track?.status !== "ready") {
			return jsonNoStore({ error: "Track not found." }, { status: 404 });
		}

		if (process.env.NODE_ENV === "production" || isR2Configured()) {
			const signedUrl = await createPresignedTrackDownloadUrl(
				track.r2ObjectKey,
			);
			return NextResponse.redirect(signedUrl, {
				status: 302,
				headers: {
					"Cache-Control": "private, no-store",
					"X-Content-Type-Options": "nosniff",
				},
			});
		}

		const { sizeBytes } = await getLocalTrackFileInfo(track.r2ObjectKey);
		const range = parseSingleByteRange(request.headers.get("range"), sizeBytes);

		if (range === "invalid") {
			return new NextResponse(null, {
				status: 416,
				headers: {
					"Content-Range": `bytes */${sizeBytes}`,
					"Cache-Control": "private, no-store",
					"X-Content-Type-Options": "nosniff",
				},
			});
		}

		if (range) {
			const slice = await readLocalTrackSlice(
				track.r2ObjectKey,
				range.start,
				range.end,
			);
			return new NextResponse(Buffer.from(slice), {
				status: 206,
				headers: {
					"Content-Type": "audio/mpeg",
					"Content-Length": String(slice.byteLength),
					"Content-Range": `bytes ${range.start}-${range.end}/${sizeBytes}`,
					"Accept-Ranges": "bytes",
					"Cache-Control": "private, no-store",
					"X-Content-Type-Options": "nosniff",
				},
			});
		}

		const fullBytes = await readLocalTrackSlice(
			track.r2ObjectKey,
			0,
			Math.max(0, sizeBytes - 1),
		);
		return new NextResponse(Buffer.from(fullBytes), {
			status: 200,
			headers: {
				"Content-Type": "audio/mpeg",
				"Content-Length": String(fullBytes.byteLength),
				"Accept-Ranges": "bytes",
				"Cache-Control": "private, no-store",
				"X-Content-Type-Options": "nosniff",
			},
		});
	} catch (error) {
		if (error instanceof TrackObjectNotFoundError) {
			return jsonNoStore({ error: "Track not found." }, { status: 404 });
		}
		return internalErrorResponse("GET /api/tracks/[trackId]/stream", error, {
			noStore: true,
		});
	}
}
