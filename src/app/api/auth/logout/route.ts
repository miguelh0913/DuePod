import type { NextRequest } from "next/server";
import { clearSessionCookie, getSessionCookieName } from "@/lib/auth/cookies";
import { hashSessionToken } from "@/lib/auth/crypto";
import {
	getSessionUserByTokenHash,
	revokeSessionByTokenHash,
} from "@/lib/auth/repository";
import {
	internalErrorResponse,
	jsonNoStore,
	verifySameOrigin,
} from "@/lib/http/responses";
import { enforceRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
	const originError = verifySameOrigin(request);
	if (originError) {
		return originError;
	}

	const rawToken = request.cookies.get(getSessionCookieName())?.value;
	const tokenHash = rawToken ? hashSessionToken(rawToken) : null;
	const now = new Date();

	try {
		const sessionUser = tokenHash
			? await getSessionUserByTokenHash(tokenHash, now)
			: null;
		const rateLimitKey = sessionUser
			? `user:${sessionUser.id}`
			: `ip:${getClientIp(request.headers)}`;
		const rateLimitResponse = await enforceRateLimit("logout", rateLimitKey);
		if (rateLimitResponse) {
			return rateLimitResponse;
		}

		if (tokenHash) {
			await revokeSessionByTokenHash(tokenHash, now);
		}

		const response = jsonNoStore({ ok: true }, { status: 200 });
		clearSessionCookie(response);
		return response;
	} catch (error) {
		const response = internalErrorResponse("POST /api/auth/logout", error, {
			noStore: true,
		});
		clearSessionCookie(response);
		return response;
	}
}
