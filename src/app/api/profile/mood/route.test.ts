import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";

const mockGetCurrentUser = vi.fn();
const mockUpdateUserMoodEmoji = vi.fn();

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
	updateUserMoodEmoji: (...args: unknown[]) => mockUpdateUserMoodEmoji(...args),
}));

import { PATCH } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	moodEmoji: null,
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};

describe("PATCH /api/profile/mood", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 when unauthenticated", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());
		const req = new NextRequest("http://localhost:3000/api/profile/mood", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ moodEmoji: "🎧" }),
		});
		const res = await PATCH(req);
		expect(res.status).toBe(401);
		expect(mockUpdateUserMoodEmoji).not.toHaveBeenCalled();
	});

	it("returns 400 for disallowed emojis, HTML, or extra fields", async () => {
		for (const body of [
			JSON.stringify({ moodEmoji: "🚀" }),
			JSON.stringify({ moodEmoji: "<b>hi</b>" }),
			JSON.stringify({ moodEmoji: "🎧", extra: 1 }),
		]) {
			const req = new NextRequest("http://localhost:3000/api/profile/mood", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body,
			});
			const res = await PATCH(req);
			expect(res.status).toBe(400);
		}
		expect(mockUpdateUserMoodEmoji).not.toHaveBeenCalled();
	});

	it("saves an allowlisted mood emoji and clears with null", async () => {
		mockUpdateUserMoodEmoji.mockResolvedValueOnce({
			found: true,
			moodEmoji: "💀",
		});
		const req = new NextRequest("http://localhost:3000/api/profile/mood", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ moodEmoji: "💀" }),
		});
		const res = await PATCH(req);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ moodEmoji: "💀" });
		expect(mockUpdateUserMoodEmoji).toHaveBeenCalledWith(AUTH_USER.id, "💀");

		mockUpdateUserMoodEmoji.mockResolvedValueOnce({
			found: true,
			moodEmoji: null,
		});
		const clearReq = new NextRequest("http://localhost:3000/api/profile/mood", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ moodEmoji: null }),
		});
		const clearRes = await PATCH(clearReq);
		expect(clearRes.status).toBe(200);
		expect(await clearRes.json()).toEqual({ moodEmoji: null });
	});
});
