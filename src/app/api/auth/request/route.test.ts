import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
});
