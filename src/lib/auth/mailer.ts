import "server-only";
import { getResendConfig } from "@/lib/env";

const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 10_000;

export interface OtpDeliveryPayload {
	email: string;
	code: string;
	expiresInMinutes: number;
}

export async function sendOtpCode(payload: OtpDeliveryPayload): Promise<void> {
	const hasProviderKey = Boolean(process.env.RESEND_API_KEY?.trim());
	const isProd = process.env.NODE_ENV === "production";

	if (!isProd && !hasProviderKey) {
		console.info(
			`[DuePod Auth - DEV] Verification code for ${payload.email}: ${payload.code} (expires in ${payload.expiresInMinutes} min)`,
		);
		return;
	}

	// Validate both RESEND_API_KEY and RESEND_FROM_EMAIL whenever Resend mode is active.
	const { apiKey, fromEmail } = getResendConfig();

	let response: Response;
	try {
		response = await fetch(RESEND_API_URL, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				from: fromEmail,
				to: [payload.email],
				subject: "Your DuePod verification code",
				text: [
					`Your DuePod verification code is: ${payload.code}`,
					"",
					`This code expires in ${payload.expiresInMinutes} minutes.`,
					"If you did not request this code, you can ignore this email.",
				].join("\n"),
			}),
			signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
		});
	} catch (error) {
		const errorName =
			error && typeof error === "object" && "name" in error
				? String((error as { name?: unknown }).name)
				: "Error";
		throw new Error(`Resend email delivery request failed (${errorName}).`);
	}

	if (!response.ok) {
		throw new Error(
			`Resend email delivery failed with status ${response.status}.`,
		);
	}
}
