import "server-only";

export interface UpstashRedisConfig {
	url: string;
	token: string;
}

export interface ResendConfig {
	apiKey: string;
	fromEmail: string;
}

function readTrimmedEnv(name: string): string {
	return process.env[name]?.trim() ?? "";
}

export function getUpstashRedisConfig(): UpstashRedisConfig {
	const url =
		readTrimmedEnv("UPSTASH_REDIS_REST_URL") ||
		readTrimmedEnv("KV_REST_API_URL");
	const token =
		readTrimmedEnv("UPSTASH_REDIS_REST_TOKEN") ||
		readTrimmedEnv("KV_REST_API_TOKEN");

	const missing: string[] = [];
	if (!url) {
		missing.push("UPSTASH_REDIS_REST_URL (or KV_REST_API_URL)");
	}
	if (!token) {
		missing.push("UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_TOKEN)");
	}

	if (missing.length > 0) {
		throw new Error(
			`Upstash Redis rate limiter is not configured (missing: ${missing.join(", ")}).`,
		);
	}

	return { url, token };
}

export function getResendConfig(): ResendConfig {
	const apiKey = readTrimmedEnv("RESEND_API_KEY");
	const fromEmail = readTrimmedEnv("RESEND_FROM_EMAIL");

	const missing: string[] = [];
	if (!apiKey) {
		missing.push("RESEND_API_KEY");
	}
	if (!fromEmail) {
		missing.push("RESEND_FROM_EMAIL");
	}

	if (missing.length > 0) {
		throw new Error(
			`Resend email delivery is not configured (missing: ${missing.join(", ")}).`,
		);
	}

	return { apiKey, fromEmail };
}
