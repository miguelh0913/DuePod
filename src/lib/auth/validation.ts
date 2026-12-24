import { z } from "zod";
import type { ThemeConfig } from "@/lib/theme/presets";

export const OTP_LENGTH = 6;
export const OTP_TTL_MINUTES = 10;
export const OTP_TTL_MS = OTP_TTL_MINUTES * 60 * 1000;
export const MAX_OTP_ATTEMPTS = 5;

function isEduEmail(email: string): boolean {
	const atIndex = email.lastIndexOf("@");
	if (atIndex <= 0 || atIndex === email.length - 1) {
		return false;
	}
	const domain = email.slice(atIndex + 1);
	return (
		domain.endsWith(".edu") && domain.length > 4 && !domain.startsWith(".")
	);
}

export const eduEmailSchema = z
	.string()
	.trim()
	.toLowerCase()
	.max(254, "Email must be 254 characters or fewer.")
	.pipe(z.email("Please enter a valid email address."))
	.refine(isEduEmail, "Only .edu email addresses are allowed.");

export const otpCodeSchema = z
	.string()
	.trim()
	.regex(/^\d{6}$/, "Verification code must be 6 digits.");

export const requestAuthSchema = z.strictObject({
	email: eduEmailSchema,
});

export const verifyAuthSchema = z.strictObject({
	email: eduEmailSchema,
	code: otpCodeSchema,
});

export type RequestAuthInput = z.infer<typeof requestAuthSchema>;
export type VerifyAuthInput = z.infer<typeof verifyAuthSchema>;

export interface AuthUserDTO {
	id: string;
	email: string;
	username: string;
	themeConfig: ThemeConfig;
}
