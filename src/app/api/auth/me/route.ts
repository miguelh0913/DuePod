import type { NextRequest } from "next/server";
import { getSessionCookieName } from "@/lib/auth/cookies";
import { getSessionUser } from "@/lib/auth/session";
import {
	internalErrorResponse,
	jsonNoStore,
	unauthorizedResponse,
} from "@/lib/http/responses";
import { enforceRateLimit, getClientIp } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
	try {
		// Only hit the DB/rate limiter when a session cookie is actually sent.
		if (request.cookies.get(getSessionCookieName())?.value) {
			const rateLimitResponse = await enforceRateLimit(
				"authMeIp",
				getClientIp(request.headers),
			);
			if (rateLimitResponse) {
				return rateLimitResponse;
			}
		}

		const user = await getSessionUser();
		if (!user) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return jsonNoStore({ user }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("GET /api/auth/me", error, {
			noStore: true,
		});
	}
}
