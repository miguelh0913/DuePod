import "server-only";

export interface OtpDeliveryPayload {
	email: string;
	code: string;
	expiresInMinutes: number;
}

export async function sendOtpCode(payload: OtpDeliveryPayload): Promise<void> {
	const hasProviderKey = Boolean(process.env.RESEND_API_KEY?.trim());

	if (process.env.NODE_ENV === "production" && !hasProviderKey) {
		throw new Error(
			"Email delivery provider is not configured in production (missing RESEND_API_KEY).",
		);
	}

	if (!hasProviderKey) {
		console.info(
			`[DuePod Auth - DEV] Verification code for ${payload.email}: ${payload.code} (expires in ${payload.expiresInMinutes} min)`,
		);
		return;
	}

	throw new Error(
		"External email provider integration is not implemented yet.",
	);
}
