import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashSessionToken } from "@/lib/auth/crypto";
import * as rateLimit from "@/lib/rate-limit";
import {
	resetInMemoryRateLimits,
	resetUpstashRateLimitClients,
} from "@/lib/rate-limit";

const mockConsumeOtpToken = vi.fn();
const mockFindOrCreateUserByEmail = vi.fn();
const mockCreateSession = vi.fn();

vi.mock("@/lib/auth/repository", () => ({
	consumeOtpToken: (...args: unknown[]) => mockConsumeOtpToken(...args),
	findOrCreateUserByEmail: (...args: unknown[]) =>
		mockFindOrCreateUserByEmail(...args),
	createSession: (...args: unknown[]) => mockCreateSession(...args),
}));

import {
	DEV_SESSION_COOKIE_NAME,
	PROD_SESSION_COOKIE_NAME,
	SESSION_TTL_SECONDS,
} from "@/lib/auth/cookies";
import { POST } from "./route";

const SAMPLE_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};

describe("POST /api/auth/verify", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		resetUpstashRateLimitClients();
		mockConsumeOtpToken.mockResolvedValue(true);
		mockFindOrCreateUserByEmail.mockResolvedValue(SAMPLE_USER);
		mockCreateSession.mockResolvedValue(undefined);
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("returns 400 with no-store for invalid JSON, non-.edu, or malformed code", async () => {
		const badBodies = [
			"{bad json",
			JSON.stringify({ email: "user@gmail.com", code: "123456" }),
			JSON.stringify({ email: "student@mit.edu", code: "12345" }),
		];

		for (const body of badBodies) {
			const request = new NextRequest("http://localhost:3000/api/auth/verify", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body,
			});
			const response = await POST(request);
			expect(response.status).toBe(400);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
		}

		expect(mockConsumeOtpToken).not.toHaveBeenCalled();
	});

	it("returns 401 with no-store when OTP is invalid, expired, or already used", async () => {
		mockConsumeOtpToken.mockResolvedValue(false);

		const request = new NextRequest("http://localhost:3000/api/auth/verify", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "student@mit.edu", code: "123456" }),
		});
		const response = await POST(request);

		expect(response.status).toBe(401);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockFindOrCreateUserByEmail).not.toHaveBeenCalled();
		expect(mockCreateSession).not.toHaveBeenCalled();
	});

	it("creates hashed session and sets opaque dev cookie with no-store", async () => {
		vi.stubEnv("NODE_ENV", "test");

		const request = new NextRequest("http://localhost:3000/api/auth/verify", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "Student@MIT.EDU", code: "042198" }),
		});
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ user: SAMPLE_USER });

		const setCookie = response.headers.get("Set-Cookie") ?? "";
		expect(setCookie).toContain(`${DEV_SESSION_COOKIE_NAME}=`);
		expect(setCookie).toContain("HttpOnly");
		expect(setCookie).toContain("SameSite=lax");
		expect(setCookie).toContain("Path=/");
		expect(setCookie).toContain(`Max-Age=${SESSION_TTL_SECONDS}`);
		expect(setCookie).not.toContain(SAMPLE_USER.email);
		expect(setCookie).not.toContain(SAMPLE_USER.username);

		const cookieValue = response.cookies.get(DEV_SESSION_COOKIE_NAME)?.value;
		expect(cookieValue).toBeTruthy();
		expect(mockCreateSession).toHaveBeenCalledWith(
			SAMPLE_USER.id,
			hashSessionToken(cookieValue ?? ""),
			expect.any(Date),
		);
	});

	it("uses __Host-duepod_session with Secure in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("AUTH_SECRET", "prod-secret-for-test-only-1234567890");
		const rlSpy = vi
			.spyOn(rateLimit, "enforceRateLimit")
			.mockResolvedValue(null);

		try {
			const request = new NextRequest("http://localhost:3000/api/auth/verify", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email: "student@mit.edu", code: "042198" }),
			});
			const response = await POST(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			const setCookie = response.headers.get("Set-Cookie") ?? "";
			expect(setCookie).toContain(`${PROD_SESSION_COOKIE_NAME}=`);
			expect(setCookie).toContain("Secure");
			expect(setCookie).toContain("HttpOnly");
			expect(setCookie).toContain("Path=/");
			expect(setCookie).not.toContain("Domain=");
		} finally {
			rlSpy.mockRestore();
		}
	});

	it("returns generic 500 with no-store on unexpected DB failure", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockCreateSession.mockRejectedValue(
			new Error("relation sessions does not exist"),
		);

		const request = new NextRequest("http://localhost:3000/api/auth/verify", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "student@mit.edu", code: "042198" }),
		});
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});

	it("returns 429 with Retry-After when per-email verify limit (10/15m) is exceeded", async () => {
		mockConsumeOtpToken.mockResolvedValue(false);

		for (let i = 0; i < 10; i += 1) {
			const res = await POST(
				new NextRequest("http://localhost:3000/api/auth/verify", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"x-real-ip": `203.0.113.${i + 1}`,
					},
					body: JSON.stringify({ email: "victim@mit.edu", code: "000000" }),
				}),
			);
			expect(res.status).toBe(401);
		}

		const limited = await POST(
			new NextRequest("http://localhost:3000/api/auth/verify", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-real-ip": "203.0.113.99",
				},
				body: JSON.stringify({ email: "victim@mit.edu", code: "000000" }),
			}),
		);
		expect(limited.status).toBe(429);
		expect(limited.headers.get("Cache-Control")).toBe("no-store");
		expect(limited.headers.get("X-RateLimit-Limit")).toBe("10");
		expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThanOrEqual(
			1,
		);
	});
});
