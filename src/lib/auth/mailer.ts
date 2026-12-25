import "server-only";
import { randomUUID } from "node:crypto";
import { getResendConfig } from "@/lib/env";

const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 10_000;

export interface OtpDeliveryPayload {
	email: string;
	code: string;
	expiresInMinutes: number;
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function buildOtpEmailHtml(code: string, expiresInMinutes: number): string {
	const safeCode = escapeHtml(code);
	return [
		"<!doctype html>",
		'<html lang="en"><body style="margin:0;padding:24px;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#18181b;">',
		'<div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;padding:32px;">',
		'<p style="margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#52525b;">DuePod</p>',
		'<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#09090b;">Your verification code</h1>',
		'<p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#3f3f46;">Enter this 6-digit code to sign in to your DuePod account:</p>',
		`<div style="margin:0 0 20px;padding:16px 20px;background:#f4f4f5;border:1px solid #e4e4e7;border-radius:8px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:0.25em;color:#09090b;">${safeCode}</div>`,
		`<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#52525b;">This code expires in ${expiresInMinutes} minutes.</p>`,
		'<p style="margin:0;font-size:13px;line-height:1.5;color:#71717a;">If you did not request this code, you can safely ignore this email.</p>',
		"</div>",
		"</body></html>",
	].join("");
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
	const replyTo = process.env.RESEND_REPLY_TO?.trim();

	const body: Record<string, unknown> = {
		from: fromEmail,
		to: [payload.email],
		subject: "Your DuePod verification code",
		text: [
			`Your DuePod verification code is: ${payload.code}`,
			"",
			`This code expires in ${payload.expiresInMinutes} minutes.`,
			"If you did not request this code, you can ignore this email.",
		].join("\n"),
		html: buildOtpEmailHtml(payload.code, payload.expiresInMinutes),
	};

	if (replyTo) {
		body.reply_to = replyTo;
	}

	let response: Response;
	try {
		response = await fetch(RESEND_API_URL, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
				"Idempotency-Key": `otp-${randomUUID()}`,
			},
			body: JSON.stringify(body),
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
