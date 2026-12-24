import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";

const mockGetCurrentUser = vi.fn();
const mockUpdateUserThemeConfig = vi.fn();

vi.mock("@/lib/auth/session", async () => {
	const actual =
		await vi.importActual<typeof import("@/lib/auth/session")>(
			"@/lib/auth/session",
		);
	return {
		...actual,
		getCurrentUser: () => mockGetCurrentUser(),
	};
});

vi.mock("@/lib/auth/repository", () => ({
	updateUserThemeConfig: (...args: unknown[]) =>
		mockUpdateUserThemeConfig(...args),
}));

import { PATCH } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};

describe("PATCH /api/profile/theme", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 before parsing JSON or validating theme", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest("http://localhost:3000/api/profile/theme", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: "{bad json",
		});
		const response = await PATCH(request);

		expect(response.status).toBe(401);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockUpdateUserThemeConfig).not.toHaveBeenCalled();
	});

	it("returns 400 on invalid JSON, missing scanlines, disallowed preset, raw CSS, or extra fields", async () => {
		const badBodies = [
			"{bad json",
			JSON.stringify({ preset: "neon-lime" }),
			JSON.stringify({ scanlines: false }),
			JSON.stringify({ preset: "custom-css", scanlines: true }),
			JSON.stringify({
				preset: "body { background: red; }",
				scanlines: true,
			}),
			JSON.stringify({
				preset: "hot-magenta",
				scanlines: true,
				css: "*{color:red}",
			}),
		];

		for (const body of badBodies) {
			const request = new NextRequest(
				"http://localhost:3000/api/profile/theme",
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body,
				},
			);
			const response = await PATCH(request);
			expect(response.status).toBe(400);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
		}

		expect(mockUpdateUserThemeConfig).not.toHaveBeenCalled();
	});

	it("updates and returns allowlisted themeConfig with no-store", async () => {
		const saved = { preset: "neon-lime" as const, scanlines: false };
		mockUpdateUserThemeConfig.mockResolvedValue(saved);

		const request = new NextRequest("http://localhost:3000/api/profile/theme", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(saved),
		});
		const response = await PATCH(request);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ themeConfig: saved });
		expect(mockUpdateUserThemeConfig).toHaveBeenCalledWith(AUTH_USER.id, saved);
	});

	it("returns generic 500 on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockUpdateUserThemeConfig.mockRejectedValue(new Error("db down"));

		const request = new NextRequest("http://localhost:3000/api/profile/theme", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ preset: "hot-magenta", scanlines: true }),
		});
		const response = await PATCH(request);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
