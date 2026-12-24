import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	DEV_SESSION_COOKIE_NAME,
	PROD_SESSION_COOKIE_NAME,
} from "@/lib/auth/cookies";
import { hashSessionToken } from "@/lib/auth/crypto";
import * as rateLimit from "@/lib/rate-limit";
import {
	resetInMemoryRateLimits,
	resetUpstashRateLimitClients,
} from "@/lib/rate-limit";

const mockGetSessionUserByTokenHash = vi.fn();
const mockRevokeSessionByTokenHash = vi.fn();

vi.mock("@/lib/auth/repository", () => ({
	getSessionUserByTokenHash: (...args: unknown[]) =>
		mockGetSessionUserByTokenHash(...args),
	revokeSessionByTokenHash: (...args: unknown[]) =>
		mockRevokeSessionByTokenHash(...args),
}));

import { POST } from "./route";

describe("POST /api/auth/logout", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		resetUpstashRateLimitClients();
		mockGetSessionUserByTokenHash.mockResolvedValue({
			id: "11111111-1111-4111-8111-111111111111",
			email: "student@mit.edu",
			username: "student_a1b2",
			themeConfig: { preset: "emo-dark", scanlines: true },
		});
		mockRevokeSessionByTokenHash.mockResolvedValue(undefined);
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("revokes hashed session token and clears cookie with no-store", async () => {
		const rawToken = "active-raw-session-token";
		const request = new NextRequest("http://localhost:3000/api/auth/logout", {
			method: "POST",
			headers: {
				cookie: `${DEV_SESSION_COOKIE_NAME}=${rawToken}`,
			},
		});
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ ok: true });
		expect(mockRevokeSessionByTokenHash).toHaveBeenCalledWith(
			hashSessionToken(rawToken),
			expect.any(Date),
		);

		const setCookie = response.headers.get("Set-Cookie") ?? "";
		expect(setCookie).toContain(`${DEV_SESSION_COOKIE_NAME}=;`);
		expect(setCookie).toContain("Max-Age=0");
	});

	it("clears __Host-duepod_session in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		const rlSpy = vi
			.spyOn(rateLimit, "enforceRateLimit")
			.mockResolvedValue(null);

		try {
			const rawToken = "prod-raw-session-token";
			const request = new NextRequest("http://localhost:3000/api/auth/logout", {
				method: "POST",
				headers: {
					cookie: `${PROD_SESSION_COOKIE_NAME}=${rawToken}`,
				},
			});
			const response = await POST(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(mockRevokeSessionByTokenHash).toHaveBeenCalledWith(
				hashSessionToken(rawToken),
				expect.any(Date),
			);
			const setCookie = response.headers.get("Set-Cookie") ?? "";
			expect(setCookie).toContain(`${PROD_SESSION_COOKIE_NAME}=;`);
			expect(setCookie).toContain("Secure");
			expect(setCookie).toContain("Max-Age=0");
		} finally {
			rlSpy.mockRestore();
		}
	});

	it("is idempotent when no session cookie is present", async () => {
		const request = new NextRequest("http://localhost:3000/api/auth/logout", {
			method: "POST",
		});
		const response = await POST(request);

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockRevokeSessionByTokenHash).not.toHaveBeenCalled();
	});

	it("returns generic 500 with no-store and still clears cookie on DB failure", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockRevokeSessionByTokenHash.mockRejectedValue(
			new Error("PG connection terminated"),
		);

		const request = new NextRequest("http://localhost:3000/api/auth/logout", {
			method: "POST",
			headers: {
				cookie: `${DEV_SESSION_COOKIE_NAME}=some-token`,
			},
		});
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ error: "Internal server error." });
		expect(response.headers.get("Set-Cookie") ?? "").toContain("Max-Age=0");
		consoleSpy.mockRestore();
	});
});
