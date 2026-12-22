import type { NextRequest } from "next/server";
import { clearSessionCookie, getSessionCookieName } from "@/lib/auth/cookies";
import { hashSessionToken } from "@/lib/auth/crypto";
import { revokeSessionByTokenHash } from "@/lib/auth/repository";
import { internalErrorResponse, jsonNoStore } from "@/lib/http/responses";

export async function POST(request: NextRequest) {
	const rawToken = request.cookies.get(getSessionCookieName())?.value;

	try {
		if (rawToken) {
			const tokenHash = hashSessionToken(rawToken);
			await revokeSessionByTokenHash(tokenHash, new Date());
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
