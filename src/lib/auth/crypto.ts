import "server-only";
import {
	createHash,
	createHmac,
	randomBytes,
	randomInt,
	timingSafeEqual,
} from "node:crypto";

// Clearly labeled dev/test-only fallback secret; production fails fast without AUTH_SECRET.
const DEV_ONLY_AUTH_SECRET =
	"dev-only-insecure-auth-secret-do-not-use-in-production";

const MIN_PROD_AUTH_SECRET_LENGTH = 32;

function getAuthSecret(): string {
	const secret = process.env.AUTH_SECRET?.trim();
	if (process.env.NODE_ENV === "production") {
		if (!secret) {
			throw new Error(
				"AUTH_SECRET environment variable is required in production.",
			);
		}
		if (
			secret === DEV_ONLY_AUTH_SECRET ||
			secret.length < MIN_PROD_AUTH_SECRET_LENGTH
		) {
			throw new Error(
				`AUTH_SECRET must be at least ${MIN_PROD_AUTH_SECRET_LENGTH} characters in production.`,
			);
		}
		return secret;
	}

	if (secret) {
		return secret;
	}

	return DEV_ONLY_AUTH_SECRET;
}

export function generateSessionToken(): string {
	return randomBytes(32).toString("base64url");
}

export function hashSessionToken(rawToken: string): string {
	return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function generateOtpCode(): string {
	return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashOtpCode(email: string, code: string): string {
	const normalizedEmail = email.trim().toLowerCase();
	return createHmac("sha256", getAuthSecret())
		.update(`${normalizedEmail}:${code}`, "utf8")
		.digest("hex");
}

export function hashesEqual(a: string, b: string): boolean {
	const bufferA = Buffer.from(a, "utf8");
	const bufferB = Buffer.from(b, "utf8");
	if (bufferA.length !== bufferB.length) {
		return false;
	}
	return timingSafeEqual(bufferA, bufferB);
}
