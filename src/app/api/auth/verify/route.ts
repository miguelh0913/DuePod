import type { NextRequest } from "next/server";
import { SESSION_TTL_MS, setSessionCookie } from "@/lib/auth/cookies";
import {
	generateSessionToken,
	hashOtpCode,
	hashSessionToken,
} from "@/lib/auth/crypto";
import {
	consumeOtpToken,
	createSession,
	findOrCreateUserByEmail,
} from "@/lib/auth/repository";
import { verifyAuthSchema } from "@/lib/auth/validation";
import {
	internalErrorResponse,
	jsonNoStore,
	unauthorizedResponse,
} from "@/lib/http/responses";
import {
	enforceRateLimit,
	getClientIp,
	hashEmailForRateLimit,
} from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
	const ipLimitResponse = await enforceRateLimit(
		"authVerifyIp",
		getClientIp(request.headers),
	);
	if (ipLimitResponse) {
		return ipLimitResponse;
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return jsonNoStore({ error: "Invalid JSON body." }, { status: 400 });
	}

	const parsed = verifyAuthSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid verification payload.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	const { email, code } = parsed.data;
	const emailLimitResponse = await enforceRateLimit(
		"authVerifyEmail",
		hashEmailForRateLimit(email),
	);
	if (emailLimitResponse) {
		return emailLimitResponse;
	}

	try {
		const now = new Date();
		const codeHash = hashOtpCode(email, code);

		const consumed = await consumeOtpToken(email, codeHash, now);
		if (!consumed) {
			return unauthorizedResponse("Invalid or expired verification code.", {
				noStore: true,
			});
		}

		const user = await findOrCreateUserByEmail(email);
		const rawSessionToken = generateSessionToken();
		const tokenHash = hashSessionToken(rawSessionToken);
		const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

		await createSession(user.id, tokenHash, expiresAt);

		const response = jsonNoStore({ user }, { status: 200 });
		setSessionCookie(response, rawSessionToken);
		return response;
	} catch (error) {
		return internalErrorResponse("POST /api/auth/verify", error, {
			noStore: true,
		});
	}
}
