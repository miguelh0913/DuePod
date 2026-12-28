import type { NextRequest } from "next/server";
import { z } from "zod";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	revokeCalendarFeed,
	rotateCalendarFeed,
} from "@/lib/calendar/repository";
import { deadlineStatusSchema } from "@/lib/deadlines/validation";
import {
	internalErrorResponse,
	jsonNoStore,
	NO_STORE_HEADERS,
	readJsonBounded,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";

const createFeedSchema = z
	.strictObject({
		statusFilter: deadlineStatusSchema.optional().default("upcoming"),
	})
	.optional()
	.default({ statusFilter: "upcoming" });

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
		return internalErrorResponse("POST /api/calendar/feed auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("userWrite", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	let rawBody: unknown;
	const contentType = request.headers.get("content-type") ?? "";
	if (contentType.includes("application/json")) {
		const jsonResult = await readJsonBounded(request);
		if (!jsonResult.ok) {
			return jsonResult.response;
		}
		rawBody = jsonResult.data;
	}

	const parsed = createFeedSchema.safeParse(rawBody);
	if (!parsed.success) {
		return jsonNoStore(
			{ error: "Invalid feed configuration.", issues: parsed.error.issues },
			{ status: 400 },
		);
	}

	try {
		const created = await rotateCalendarFeed(user.id, parsed.data.statusFilter);
		const origin = request.nextUrl.origin;
		const feedUrl = `${origin}/api/calendar/feed/${created.token}.ics`;
		const webcalUrl = feedUrl.replace(/^https?:/, "webcal:");
		return jsonNoStore(
			{
				feedUrl,
				webcalUrl,
				createdAt: created.createdAt,
				statusFilter: created.statusFilter,
			},
			{ status: 201 },
		);
	} catch (error) {
		return internalErrorResponse("POST /api/calendar/feed", error, {
			noStore: true,
		});
	}
}

export async function DELETE(request: NextRequest) {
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
		return internalErrorResponse("DELETE /api/calendar/feed auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("userWrite", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	try {
		await revokeCalendarFeed(user.id);
		return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
	} catch (error) {
		return internalErrorResponse("DELETE /api/calendar/feed", error, {
			noStore: true,
		});
	}
}
