import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendOtpCode } from "./mailer";

describe("sendOtpCode", () => {
	const originalFetch = globalThis.fetch;

	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		globalThis.fetch = originalFetch;
	});

	it("logs OTP in non-production when RESEND_API_KEY is unset", async () => {
		const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
		vi.stubEnv("NODE_ENV", "test");
		vi.stubEnv("RESEND_API_KEY", "");

		await sendOtpCode({
			email: "student@mit.edu",
			code: "123456",
			expiresInMinutes: 10,
		});

		expect(infoSpy).toHaveBeenCalledTimes(1);
		infoSpy.mockRestore();
	});

	it("fails fast in production when RESEND_API_KEY or RESEND_FROM_EMAIL is missing", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("RESEND_API_KEY", "");
		vi.stubEnv("RESEND_FROM_EMAIL", "");

		await expect(
			sendOtpCode({
				email: "student@mit.edu",
				code: "123456",
				expiresInMinutes: 10,
			}),
		).rejects.toThrow(/RESEND_API_KEY.*RESEND_FROM_EMAIL/);

		vi.stubEnv("RESEND_API_KEY", "re_test_key");
		await expect(
			sendOtpCode({
				email: "student@mit.edu",
				code: "123456",
				expiresInMinutes: 10,
			}),
		).rejects.toThrow(/RESEND_FROM_EMAIL/);
	});

	it("posts plain-text OTP email to Resend API when configured", async () => {
		const mockFetch = vi.fn().mockResolvedValue(
			new Response(JSON.stringify({ id: "email_123" }), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			}),
		);
		globalThis.fetch = mockFetch;
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("RESEND_API_KEY", "re_live_secret");
		vi.stubEnv("RESEND_FROM_EMAIL", "DuePod <noreply@duepod.app>");

		await sendOtpCode({
			email: "student@mit.edu",
			code: "654321",
			expiresInMinutes: 10,
		});

		expect(mockFetch).toHaveBeenCalledTimes(1);
		const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("https://api.resend.com/emails");
		expect(init.method).toBe("POST");
		const headers = init.headers as Record<string, string>;
		expect(headers.Authorization).toBe("Bearer re_live_secret");
		const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
		expect(payload.from).toBe("DuePod <noreply@duepod.app>");
		expect(payload.to).toEqual(["student@mit.edu"]);
		expect(String(payload.text)).toContain("654321");
		expect(payload).not.toHaveProperty("html");
	});

	it("throws a sanitized error on non-2xx Resend response", async () => {
		globalThis.fetch = vi
			.fn()
			.mockResolvedValue(
				new Response("secret upstream error", { status: 403 }),
			);
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("RESEND_API_KEY", "re_live_secret");
		vi.stubEnv("RESEND_FROM_EMAIL", "DuePod <noreply@duepod.app>");

		await expect(
			sendOtpCode({
				email: "student@mit.edu",
				code: "654321",
				expiresInMinutes: 10,
			}),
		).rejects.toThrow("Resend email delivery failed with status 403.");
	});
});
