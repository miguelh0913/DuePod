import { createHash, createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	generateOtpCode,
	generateSessionToken,
	hashesEqual,
	hashOtpCode,
	hashSessionToken,
} from "./crypto";

describe("auth crypto helpers", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("generates unique high-entropy session tokens and SHA-256 hashes them", () => {
		const tokenA = generateSessionToken();
		const tokenB = generateSessionToken();

		expect(tokenA).not.toBe(tokenB);
		expect(tokenA.length).toBeGreaterThanOrEqual(40);
		expect(hashSessionToken(tokenA)).toBe(
			createHash("sha256").update(tokenA, "utf8").digest("hex"),
		);
	});

	it("generates 6-digit zero-padded OTP codes", () => {
		for (let i = 0; i < 25; i += 1) {
			expect(generateOtpCode()).toMatch(/^\d{6}$/);
		}
	});

	it("hashes OTPs with HMAC-SHA256 using AUTH_SECRET and normalizes email", () => {
		vi.stubEnv("AUTH_SECRET", "test-secret-value-123");

		const digest = hashOtpCode("  User@MIT.EDU ", "012345");
		const expected = createHmac("sha256", "test-secret-value-123")
			.update("user@mit.edu:012345", "utf8")
			.digest("hex");

		expect(digest).toBe(expected);
		expect(digest).not.toBe(
			createHash("sha256").update("user@mit.edu:012345", "utf8").digest("hex"),
		);

		vi.stubEnv("AUTH_SECRET", "different-secret-value-456");
		expect(hashOtpCode("user@mit.edu", "012345")).not.toBe(digest);
	});

	it("allows dev fallback when AUTH_SECRET is unset outside production", () => {
		vi.stubEnv("NODE_ENV", "test");
		vi.stubEnv("AUTH_SECRET", "");

		const digest = hashOtpCode("user@mit.edu", "654321");
		expect(digest).toMatch(/^[0-9a-f]{64}$/);
	});

	it("fails fast in production when AUTH_SECRET is missing or blank", () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("AUTH_SECRET", "");

		expect(() => hashOtpCode("user@mit.edu", "654321")).toThrow(
			/AUTH_SECRET.*production/i,
		);

		vi.stubEnv("AUTH_SECRET", "   ");
		expect(() => hashOtpCode("user@mit.edu", "654321")).toThrow(
			/AUTH_SECRET.*production/i,
		);
	});

	it("compares digests safely with hashesEqual", () => {
		const a = hashSessionToken("token-a");
		const b = hashSessionToken("token-b");

		expect(hashesEqual(a, a)).toBe(true);
		expect(hashesEqual(a, b)).toBe(false);
		expect(hashesEqual(a, a.slice(0, 10))).toBe(false);
	});
});
