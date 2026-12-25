import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockUpstashLimit = vi.fn();
const mockRatelimitCtor = vi.fn();
const mockRedisCtor = vi.fn();

vi.mock("@upstash/ratelimit", () => ({
	Ratelimit: Object.assign(
		class MockRatelimit {
			constructor(options: unknown) {
				mockRatelimitCtor(options);
			}
			limit(identifier: string) {
				return mockUpstashLimit(identifier);
			}
		},
		{
			slidingWindow: (tokens: number, window: string) => ({
				tokens,
				window,
			}),
		},
	),
}));

vi.mock("@upstash/redis", () => ({
	Redis: class MockRedis {
		constructor(options: unknown) {
			mockRedisCtor(options);
		}
	},
}));

import {
	checkRateLimit,
	enforceRateLimit,
	getClientIp,
	hashEmailForRateLimit,
	RATE_LIMIT_SPECS,
	resetInMemoryRateLimits,
	resetUpstashRateLimitClients,
} from "./rate-limit";

describe("rate-limit", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		resetUpstashRateLimitClients();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("uses distinct prefixes for every limiter", () => {
		const prefixes = Object.values(RATE_LIMIT_SPECS).map((spec) => spec.prefix);
		expect(new Set(prefixes).size).toBe(prefixes.length);
		for (const prefix of prefixes) {
			expect(prefix.startsWith("duepod:rl:")).toBe(true);
		}
	});

	it("extracts trusted client IP from x-real-ip, then first x-forwarded-for hop", () => {
		expect(
			getClientIp(
				new Headers({
					"x-real-ip": "203.0.113.10",
					"x-forwarded-for": "198.51.100.1, 10.0.0.1",
				}),
			),
		).toBe("203.0.113.10");

		expect(
			getClientIp(
				new Headers({
					"x-forwarded-for": "198.51.100.5, 10.0.0.2",
				}),
			),
		).toBe("198.51.100.5");

		expect(getClientIp(new Headers({}))).toBe("unknown");
		expect(getClientIp(new Headers({ "x-real-ip": "not an ip!" }))).toBe(
			"unknown",
		);
	});

	it("hashes normalized emails deterministically with SHA-256", () => {
		const a = hashEmailForRateLimit("  Student@MIT.EDU ");
		const b = hashEmailForRateLimit("student@mit.edu");
		expect(a).toBe(b);
		expect(a).toMatch(/^[0-9a-f]{64}$/);
		expect(a).not.toContain("student@mit.edu");
	});

	it("enforces in-memory sliding window and resets after window expires", async () => {
		const base = 1_700_000_000_000;
		const key = "email-hash-1";

		expect((await checkRateLimit("authRequestEmail", key, base)).allowed).toBe(
			true,
		);
		expect(
			(await checkRateLimit("authRequestEmail", key, base + 1000)).allowed,
		).toBe(true);
		expect(
			(await checkRateLimit("authRequestEmail", key, base + 2000)).allowed,
		).toBe(true);

		const blocked = await checkRateLimit("authRequestEmail", key, base + 3000);
		expect(blocked.allowed).toBe(false);
		expect(blocked.remaining).toBe(0);
		expect(blocked.limit).toBe(3);
		expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

		const afterFirstSlotExpires = await checkRateLimit(
			"authRequestEmail",
			key,
			base + 15 * 60 * 1000 + 1,
		);
		expect(afterFirstSlotExpires.allowed).toBe(true);
		expect(afterFirstSlotExpires.remaining).toBe(0);

		const afterAllExpire = await checkRateLimit(
			"authRequestEmail",
			key,
			base + 30 * 60 * 1000 + 10_000,
		);
		expect(afterAllExpire.allowed).toBe(true);
		expect(afterAllExpire.remaining).toBe(2);
	});

	it("isolates buckets across distinct limiter prefixes", async () => {
		const id = "shared-id";
		for (let i = 0; i < 3; i += 1) {
			expect((await checkRateLimit("authRequestEmail", id)).allowed).toBe(true);
		}
		expect((await checkRateLimit("authRequestEmail", id)).allowed).toBe(false);
		expect((await checkRateLimit("authVerifyEmail", id)).allowed).toBe(true);
	});

	it("returns standardized 429 headers from enforceRateLimit", async () => {
		for (let i = 0; i < 3; i += 1) {
			expect(await enforceRateLimit("authRequestEmail", "spam")).toBeNull();
		}

		const response = await enforceRateLimit("authRequestEmail", "spam");
		expect(response).not.toBeNull();
		expect(response?.status).toBe(429);
		expect(response?.headers.get("Cache-Control")).toBe("no-store");
		expect(Number(response?.headers.get("Retry-After"))).toBeGreaterThanOrEqual(
			1,
		);
		expect(response?.headers.get("X-RateLimit-Limit")).toBe("3");
		expect(response?.headers.get("X-RateLimit-Remaining")).toBe("0");
		expect(
			Number(response?.headers.get("X-RateLimit-Reset")),
		).toBeGreaterThanOrEqual(1);
		expect(await response?.json()).toEqual({
			error: "Too many requests. Please try again later.",
		});
	});

	it("fails fast in production when Upstash env vars are missing", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
		vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
		vi.stubEnv("KV_REST_API_URL", "");
		vi.stubEnv("KV_REST_API_TOKEN", "");

		await expect(enforceRateLimit("authRequestIp", "1.2.3.4")).rejects.toThrow(
			/UPSTASH_REDIS_REST_URL/,
		);
	});

	it("accepts Vercel Marketplace KV_REST_API_* fallback env vars", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
		vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
		vi.stubEnv("KV_REST_API_URL", "https://kv.example.com");
		vi.stubEnv("KV_REST_API_TOKEN", "kv-secret-token");
		mockUpstashLimit.mockResolvedValue({
			success: true,
			limit: 15,
			remaining: 14,
			reset: Date.now() + 60_000,
		});

		const response = await enforceRateLimit("authRequestIp", "203.0.113.2");
		expect(response).toBeNull();
		expect(mockRedisCtor).toHaveBeenCalledWith({
			url: "https://kv.example.com",
			token: "kv-secret-token",
		});
	});

	it("fails closed (503) on auth/syllabus limiters when Redis throws in production", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.com");
		vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "secret-token");
		mockUpstashLimit.mockRejectedValue(new Error("Redis connection refused"));

		const response = await enforceRateLimit("authRequestIp", "203.0.113.1");
		expect(response?.status).toBe(503);
		expect(response?.headers.get("Cache-Control")).toBe("no-store");
		expect(await response?.json()).toEqual({
			error: "Service temporarily unavailable. Please try again.",
		});

		const logLine = String(consoleSpy.mock.calls[0]?.[0] ?? "");
		expect(logLine).toContain("policy=fail-closed");
		expect(logLine).not.toContain("secret-token");
		expect(logLine).not.toContain("203.0.113.1");
		consoleSpy.mockRestore();
	});

	it("fails open on userWrite limiter when Redis throws in production", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.com");
		vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "secret-token");
		mockUpstashLimit.mockRejectedValue(new Error("Redis timeout"));

		const response = await enforceRateLimit("userWrite", "user-123");
		expect(response).toBeNull();

		const logLine = String(consoleSpy.mock.calls[0]?.[0] ?? "");
		expect(logLine).toContain("policy=fail-open");
		expect(logLine).not.toContain("secret-token");
		expect(logLine).not.toContain("user-123");
		consoleSpy.mockRestore();
	});
});
