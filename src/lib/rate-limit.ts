import "server-only";
import { createHash } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import type { NextResponse } from "next/server";
import { getUpstashRedisConfig } from "@/lib/env";
import {
	rateLimitExceededResponse,
	serviceUnavailableResponse,
} from "@/lib/http/responses";

export type RateLimiterName =
	| "authRequestIp"
	| "authRequestEmail"
	| "authVerifyIp"
	| "authVerifyEmail"
	| "authMeIp"
	| "userWrite"
	| "logout"
	| "syllabusBurst"
	| "trackUpload"
	| "trackStream"
	| "calendarExport"
	| "calendarFeedIp"
	| "calendarFeedToken";

export type RateLimitFailureMode = "closed" | "open";

interface LimiterSpec {
	prefix: string;
	limit: number;
	windowMs: number;
	windowDuration: `${number} ${"s" | "m" | "h" | "d"}`;
	failureMode: RateLimitFailureMode;
}

export const RATE_LIMIT_SPECS: Record<RateLimiterName, LimiterSpec> = {
	authRequestIp: {
		prefix: "duepod:rl:auth-request-ip",
		limit: 15,
		windowMs: 15 * 60 * 1000,
		windowDuration: "15 m",
		failureMode: "closed",
	},
	authRequestEmail: {
		prefix: "duepod:rl:auth-request-email",
		limit: 3,
		windowMs: 15 * 60 * 1000,
		windowDuration: "15 m",
		failureMode: "closed",
	},
	authVerifyIp: {
		prefix: "duepod:rl:auth-verify-ip",
		limit: 20,
		windowMs: 15 * 60 * 1000,
		windowDuration: "15 m",
		failureMode: "closed",
	},
	authVerifyEmail: {
		prefix: "duepod:rl:auth-verify-email",
		limit: 10,
		windowMs: 15 * 60 * 1000,
		windowDuration: "15 m",
		failureMode: "closed",
	},
	authMeIp: {
		prefix: "duepod:rl:auth-me-ip",
		limit: 120,
		windowMs: 60 * 1000,
		windowDuration: "1 m",
		failureMode: "open",
	},
	userWrite: {
		prefix: "duepod:rl:user-write",
		limit: 60,
		windowMs: 60 * 1000,
		windowDuration: "1 m",
		failureMode: "open",
	},
	logout: {
		prefix: "duepod:rl:logout",
		limit: 60,
		windowMs: 60 * 1000,
		windowDuration: "1 m",
		failureMode: "open",
	},
	syllabusBurst: {
		prefix: "duepod:rl:syllabus-burst",
		limit: 10,
		windowMs: 10 * 60 * 1000,
		windowDuration: "10 m",
		failureMode: "closed",
	},
	trackUpload: {
		prefix: "duepod:rl:track-upload",
		limit: 15,
		windowMs: 10 * 60 * 1000,
		windowDuration: "10 m",
		failureMode: "closed",
	},
	trackStream: {
		prefix: "duepod:rl:track-stream",
		limit: 120,
		windowMs: 60 * 1000,
		windowDuration: "1 m",
		failureMode: "open",
	},
	calendarExport: {
		prefix: "duepod:rl:calendar-export",
		limit: 20,
		windowMs: 10 * 60 * 1000,
		windowDuration: "10 m",
		failureMode: "closed",
	},
	calendarFeedIp: {
		prefix: "duepod:rl:calendar-feed-ip",
		limit: 60,
		windowMs: 10 * 60 * 1000,
		windowDuration: "10 m",
		failureMode: "closed",
	},
	calendarFeedToken: {
		prefix: "duepod:rl:calendar-feed-token",
		limit: 30,
		windowMs: 10 * 60 * 1000,
		windowDuration: "10 m",
		failureMode: "closed",
	},
};

export interface RateLimitResult {
	allowed: boolean;
	unavailable?: boolean;
	limit: number;
	remaining: number;
	resetAtSeconds: number;
	retryAfterSeconds: number;
}

const MAX_IP_LENGTH = 64;
const IP_CHAR_REGEX = /^[0-9a-fA-F.:]+$/;

const inMemoryBuckets = new Map<string, number[]>();
const upstashLimiters = new Map<RateLimiterName, Ratelimit>();
let cachedRedisClient: Redis | null = null;
let cachedRedisConfigKey = "";

export function resetInMemoryRateLimits(): void {
	inMemoryBuckets.clear();
}

export function resetUpstashRateLimitClients(): void {
	upstashLimiters.clear();
	cachedRedisClient = null;
	cachedRedisConfigKey = "";
}

function sanitizeIpCandidate(raw: string | undefined): string | null {
	const candidate = raw?.trim();
	if (!candidate || candidate.length > MAX_IP_LENGTH) {
		return null;
	}
	if (!IP_CHAR_REGEX.test(candidate)) {
		return null;
	}
	return candidate;
}

/**
 * Derives the client IP from edge proxy headers.
 * Production deployments must run behind a proxy that overwrites x-real-ip (e.g. Vercel);
 * if self-hosting behind a proxy that only appends X-Forwarded-For, replace with trusted-hop parsing.
 */
export function getClientIp(headers: Headers): string {
	const realIp = sanitizeIpCandidate(headers.get("x-real-ip") ?? undefined);
	if (realIp) {
		return realIp;
	}

	const forwardedFor = headers.get("x-forwarded-for");
	if (forwardedFor) {
		const firstHop = sanitizeIpCandidate(forwardedFor.split(",", 1)[0]);
		if (firstHop) {
			return firstHop;
		}
	}

	return "unknown";
}

export function hashEmailForRateLimit(email: string): string {
	const normalized = email.trim().toLowerCase();
	return createHash("sha256").update(normalized, "utf8").digest("hex");
}

function getUpstashLimiter(name: RateLimiterName): Ratelimit {
	// Fail fast in production if Upstash credentials are missing (outside outage try/catch).
	const config = getUpstashRedisConfig();
	const configKey = `${config.url}:${config.token}`;
	if (!cachedRedisClient || cachedRedisConfigKey !== configKey) {
		cachedRedisClient = new Redis({
			url: config.url,
			token: config.token,
		});
		cachedRedisConfigKey = configKey;
		upstashLimiters.clear();
	}

	const existing = upstashLimiters.get(name);
	if (existing) {
		return existing;
	}

	const spec = RATE_LIMIT_SPECS[name];
	const limiter = new Ratelimit({
		redis: cachedRedisClient,
		limiter: Ratelimit.slidingWindow(spec.limit, spec.windowDuration),
		prefix: spec.prefix,
	});
	upstashLimiters.set(name, limiter);
	return limiter;
}

function checkInMemorySlidingWindow(
	spec: LimiterSpec,
	identifier: string,
	nowMs: number,
): RateLimitResult {
	const bucketKey = `${spec.prefix}:${identifier}`;
	const windowStart = nowMs - spec.windowMs;
	const existing = inMemoryBuckets.get(bucketKey) ?? [];
	const active = existing.filter((timestamp) => timestamp > windowStart);

	if (active.length >= spec.limit) {
		const oldest = active[0] ?? nowMs;
		const resetAtMs = oldest + spec.windowMs;
		const retryAfterSeconds = Math.max(
			1,
			Math.ceil((resetAtMs - nowMs) / 1000),
		);
		inMemoryBuckets.set(bucketKey, active);
		return {
			allowed: false,
			limit: spec.limit,
			remaining: 0,
			resetAtSeconds: Math.ceil(resetAtMs / 1000),
			retryAfterSeconds,
		};
	}

	active.push(nowMs);
	inMemoryBuckets.set(bucketKey, active);

	const oldest = active[0] ?? nowMs;
	return {
		allowed: true,
		limit: spec.limit,
		remaining: Math.max(0, spec.limit - active.length),
		resetAtSeconds: Math.ceil((oldest + spec.windowMs) / 1000),
		retryAfterSeconds: 0,
	};
}

function logSanitizedRateLimitError(
	name: RateLimiterName,
	failureMode: RateLimitFailureMode,
	error: unknown,
): void {
	const errorName =
		error && typeof error === "object" && "name" in error
			? String((error as { name?: unknown }).name)
			: "Error";
	console.error(
		`[rate-limit] limiter=${name} policy=fail-${failureMode} error=${errorName}`,
	);
}

export async function checkRateLimit(
	name: RateLimiterName,
	identifier: string,
	nowMs: number = Date.now(),
): Promise<RateLimitResult> {
	const spec = RATE_LIMIT_SPECS[name];

	if (process.env.NODE_ENV !== "production") {
		return checkInMemorySlidingWindow(spec, identifier, nowMs);
	}

	// Validate Upstash config before entering outage fallback so missing prod env always fails fast.
	const limiter = getUpstashLimiter(name);

	try {
		const result = await limiter.limit(identifier);
		const resetAtMs = result.reset;
		const resetAtSeconds = Math.ceil(resetAtMs / 1000);
		if (!result.success) {
			return {
				allowed: false,
				limit: result.limit,
				remaining: 0,
				resetAtSeconds,
				retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
			};
		}

		return {
			allowed: true,
			limit: result.limit,
			remaining: Math.max(0, result.remaining),
			resetAtSeconds,
			retryAfterSeconds: 0,
		};
	} catch (error) {
		logSanitizedRateLimitError(name, spec.failureMode, error);
		if (spec.failureMode === "open") {
			return {
				allowed: true,
				limit: spec.limit,
				remaining: spec.limit,
				resetAtSeconds: Math.ceil((nowMs + spec.windowMs) / 1000),
				retryAfterSeconds: 0,
			};
		}

		return {
			allowed: false,
			unavailable: true,
			limit: spec.limit,
			remaining: 0,
			resetAtSeconds: Math.ceil((nowMs + spec.windowMs) / 1000),
			retryAfterSeconds: Math.max(1, Math.ceil(spec.windowMs / 1000)),
		};
	}
}

export async function enforceRateLimit(
	name: RateLimiterName,
	identifier: string,
): Promise<NextResponse | null> {
	const result = await checkRateLimit(name, identifier);
	if (result.allowed) {
		return null;
	}
	if (result.unavailable) {
		return serviceUnavailableResponse();
	}
	return rateLimitExceededResponse({
		limit: result.limit,
		remaining: result.remaining,
		resetAtSeconds: result.resetAtSeconds,
		retryAfterSeconds: result.retryAfterSeconds,
	});
}
