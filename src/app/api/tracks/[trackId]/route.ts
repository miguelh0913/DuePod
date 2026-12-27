import { type NextRequest, NextResponse } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	internalErrorResponse,
	jsonNoStore,
	NO_STORE_HEADERS,
	unauthorizedResponse,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";
import { deleteTrackObjectBestEffort } from "@/lib/storage/r2";
import {
	deleteTrackForUser,
	toTrackDTO,
	updateTrackMetadataForUser,
} from "@/lib/tracks/repository";
import {
	sanitizeTrackArtist,
	trackIdParamSchema,
	updateTrackSchema,
} from "@/lib/tracks/validation";

interface TrackItemRouteContext {
	params: Promise<{ trackId: string }>;
}

export async function PATCH(
	request: NextRequest,
	context: TrackItemRouteContext,
) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse("PATCH /api/tracks/[trackId] auth", error, {
			noStore: true,
		});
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

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return jsonNoStore({ error: "Invalid JSON body." }, { status: 400 });
	}

	const parsedBody = updateTrackSchema.safeParse(body);
	if (!parsedBody.success) {
		return jsonNoStore(
			{
				error: "Invalid track metadata.",
				issues: parsedBody.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const updates: { title?: string; artist?: string | null } = {};
		if (parsedBody.data.title !== undefined) {
			updates.title = parsedBody.data.title;
		}
		if (parsedBody.data.artist !== undefined) {
			updates.artist = sanitizeTrackArtist(parsedBody.data.artist);
		}

		const updated = await updateTrackMetadataForUser(
			user.id,
			parsedParams.data.trackId,
			updates,
		);
		if (!updated) {
			return jsonNoStore({ error: "Track not found." }, { status: 404 });
		}

		return jsonNoStore({ track: toTrackDTO(updated) }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("PATCH /api/tracks/[trackId]", error, {
			noStore: true,
		});
	}
}

export async function DELETE(
	_request: NextRequest,
	context: TrackItemRouteContext,
) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse("DELETE /api/tracks/[trackId] auth", error, {
			noStore: true,
		});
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
		const deleted = await deleteTrackForUser(
			user.id,
			parsedParams.data.trackId,
		);
		if (!deleted) {
			return jsonNoStore({ error: "Track not found." }, { status: 404 });
		}

		await deleteTrackObjectBestEffort(deleted.r2ObjectKey);
		return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
	} catch (error) {
		return internalErrorResponse("DELETE /api/tracks/[trackId]", error, {
			noStore: true,
		});
	}
}
