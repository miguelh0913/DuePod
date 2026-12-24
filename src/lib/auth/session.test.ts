import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashSessionToken } from "./crypto";

const mockCookieGet = vi.fn();
const mockGetSessionUserByTokenHash = vi.fn();

vi.mock("next/headers", () => ({
	cookies: vi.fn(async () => ({
		get: mockCookieGet,
	})),
}));

vi.mock("./repository", () => ({
	getSessionUserByTokenHash: (...args: unknown[]) =>
		mockGetSessionUserByTokenHash(...args),
}));

import { DEV_SESSION_COOKIE_NAME, PROD_SESSION_COOKIE_NAME } from "./cookies";
import {
	getCurrentUser,
	getSessionUser,
	UnauthenticatedError,
} from "./session";

const SAMPLE_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};

describe("session helpers", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("returns null and throws UnauthenticatedError when session cookie is missing", async () => {
		mockCookieGet.mockReturnValue(undefined);

		expect(await getSessionUser()).toBeNull();
		await expect(getCurrentUser()).rejects.toBeInstanceOf(UnauthenticatedError);
		expect(mockCookieGet).toHaveBeenCalledWith(DEV_SESSION_COOKIE_NAME);
		expect(mockGetSessionUserByTokenHash).not.toHaveBeenCalled();
	});

	it("reads __Host-duepod_session in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		mockCookieGet.mockReturnValue(undefined);

		expect(await getSessionUser()).toBeNull();
		expect(mockCookieGet).toHaveBeenCalledWith(PROD_SESSION_COOKIE_NAME);
	});

	it("hashes the raw cookie token before querying the repository", async () => {
		const rawToken = "opaque-raw-token-value";
		mockCookieGet.mockReturnValue({ value: rawToken });
		mockGetSessionUserByTokenHash.mockResolvedValue(SAMPLE_USER);

		const user = await getCurrentUser();
		expect(user).toEqual(SAMPLE_USER);
		expect(mockGetSessionUserByTokenHash).toHaveBeenCalledWith(
			hashSessionToken(rawToken),
			expect.any(Date),
			undefined,
		);
	});

	it("returns null and throws UnauthenticatedError for expired/revoked/unknown tokens", async () => {
		mockCookieGet.mockReturnValue({ value: "stale-token" });
		mockGetSessionUserByTokenHash.mockResolvedValue(null);

		expect(await getSessionUser()).toBeNull();
		await expect(getCurrentUser()).rejects.toBeInstanceOf(UnauthenticatedError);
	});
});
