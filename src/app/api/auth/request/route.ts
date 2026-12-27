import type { NextRequest } from "next/server";
import { generateOtpCode, hashOtpCode } from "@/lib/auth/crypto";
import { sendOtpCode } from "@/lib/auth/mailer";
import { issueOtpToken } from "@/lib/auth/repository";
import {
	OTP_TTL_MINUTES,
	OTP_TTL_MS,
	requestAuthSchema,
} from "@/lib/auth/validation";
import {
	internalErrorResponse,
	jsonNoStore,
	readJsonBounded,
	verifySameOrigin,
} from "@/lib/http/responses";
import {
	enforceRateLimit,
	getClientIp,
	hashEmailForRateLimit,
} from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
	const originError = verifySameOrigin(request);
	if (originError) {
		return originError;
	}

	const ipLimitResponse = await enforceRateLimit(
		"authRequestIp",
		getClientIp(request.headers),
	);
	if (ipLimitResponse) {
		return ipLimitResponse;
	}

	const jsonResult = await readJsonBounded(request);
	if (!jsonResult.ok) {
		return jsonResult.response;
	}
	const body = jsonResult.data;

	const parsed = requestAuthSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid email address.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	const { email } = parsed.data;
	const emailLimitResponse = await enforceRateLimit(
		"authRequestEmail",
		hashEmailForRateLimit(email),
	);
	if (emailLimitResponse) {
		return emailLimitResponse;
	}

	try {
		const code = generateOtpCode();
		const codeHash = hashOtpCode(email, code);
		const now = new Date();
		const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

		await issueOtpToken(email, codeHash, expiresAt, now);
		await sendOtpCode({ email, code, expiresInMinutes: OTP_TTL_MINUTES });

		return jsonNoStore(
			{
				ok: true,
				expiresInMinutes: OTP_TTL_MINUTES,
			},
			{ status: 200 },
		);
	} catch (error) {
		return internalErrorResponse("POST /api/auth/request", error, {
			noStore: true,
		});
	}
}
