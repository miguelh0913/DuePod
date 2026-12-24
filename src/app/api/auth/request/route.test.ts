import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";

const mockIssueOtpToken = vi.fn();
const mockSendOtpCode = vi.fn();

vi.mock("@/lib/auth/repository", () => ({
	issueOtpToken: (...args: unknown[]) => mockIssueOtpToken(...args),
}));

vi.mock("@/lib/auth/mailer", () => ({
	sendOtpCode: (...args: unknown[]) => mockSendOtpCode(...args),
}));

import { POST } from "./route";

describe("POST /api/auth/request", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockIssueOtpToken.mockResolvedValue(undefined);
		mockSendOtpCode.mockResolvedValue(undefined);
	});

	it("rejects invalid JSON with 400 and Cache-Control: no-store", async () => {
		const request = new NextRequest("http://localhost:3000/api/auth/request", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{bad json",
		});
		const response = await POST(request);

		expect(response.status).toBe(400);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockIssueOtpToken).not.toHaveBeenCalled();
		expect(mockSendOtpCode).not.toHaveBeenCalled();
	});

	it("rejects non-.edu emails with 400 without issuing tokens or sending mail", async () => {
		const request = new NextRequest("http://localhost:3000/api/auth/request", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "student@gmail.com" }),
		});
		const response = await POST(request);

		expect(response.status).toBe(400);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockIssueOtpToken).not.toHaveBeenCalled();
		expect(mockSendOtpCode).not.toHaveBeenCalled();
	});

	it("issues a hashed OTP and sends it for valid .edu emails", async () => {
		const request = new NextRequest("http://localhost:3000/api/auth/request", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "  Student@MIT.EDU " }),
		});
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ ok: true, expiresInMinutes: 10 });

		expect(mockIssueOtpToken).toHaveBeenCalledTimes(1);
		const [storedEmail, storedHash, expiresAt] = mockIssueOtpToken.mock
			.calls[0] as [string, string, Date];
		expect(storedEmail).toBe("student@mit.edu");
		expect(storedHash).toMatch(/^[0-9a-f]{64}$/);
		expect(expiresAt).toBeInstanceOf(Date);

		expect(mockSendOtpCode).toHaveBeenCalledWith({
			email: "student@mit.edu",
			code: expect.stringMatching(/^\d{6}$/),
			expiresInMinutes: 10,
		});
		const [{ code: sentCode }] = mockSendOtpCode.mock.calls[0] as [
			{ code: string },
		];
		expect(storedHash).not.toBe(sentCode);
	});

	it("returns generic 500 with no-store on unexpected DB failure", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockIssueOtpToken.mockRejectedValue(
			new Error("postgres://secret password connection refused"),
		);

		const request = new NextRequest("http://localhost:3000/api/auth/request", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "student@mit.edu" }),
		});
		const response = await POST(request);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ error: "Internal server error." });
		expect(mockSendOtpCode).not.toHaveBeenCalled();
		consoleSpy.mockRestore();
	});

	it("returns 429 with Retry-After and X-RateLimit headers when per-email limit is exceeded", async () => {
		for (let i = 0; i < 3; i += 1) {
			const res = await POST(
				new NextRequest("http://localhost:3000/api/auth/request", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"x-real-ip": `203.0.113.${i + 1}`,
					},
					body: JSON.stringify({ email: "spammer@mit.edu" }),
				}),
			);
			expect(res.status).toBe(200);
		}

		const limited = await POST(
			new NextRequest("http://localhost:3000/api/auth/request", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-real-ip": "203.0.113.99",
				},
				body: JSON.stringify({ email: "SPAMMER@mit.edu" }),
			}),
		);
		expect(limited.status).toBe(429);
		expect(limited.headers.get("Cache-Control")).toBe("no-store");
		expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThanOrEqual(
			1,
		);
		expect(limited.headers.get("X-RateLimit-Limit")).toBe("3");
		expect(limited.headers.get("X-RateLimit-Remaining")).toBe("0");
		expect(limited.headers.get("X-RateLimit-Reset")).toBeTruthy();
	});

	it("returns 429 when campus-NAT-friendly per-IP limit (15/15m) is exceeded", async () => {
		for (let i = 0; i < 15; i += 1) {
			const res = await POST(
				new NextRequest("http://localhost:3000/api/auth/request", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"x-real-ip": "198.51.100.10",
					},
					body: JSON.stringify({ email: `student${i}@mit.edu` }),
				}),
			);
			expect(res.status).toBe(200);
		}

		const limited = await POST(
			new NextRequest("http://localhost:3000/api/auth/request", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-real-ip": "198.51.100.10",
				},
				body: JSON.stringify({ email: "student99@mit.edu" }),
			}),
		);
		expect(limited.status).toBe(429);
		expect(limited.headers.get("X-RateLimit-Limit")).toBe("15");
	});
});
