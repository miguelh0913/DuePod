import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UsernameTakenError } from "@/lib/auth/repository";
import { UnauthenticatedError } from "@/lib/auth/session";
import { RATE_LIMIT_SPECS, resetInMemoryRateLimits } from "@/lib/rate-limit";

const mockGetCurrentUser = vi.fn();
const mockUpdateUserUsername = vi.fn();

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

vi.mock("@/lib/auth/repository", async () => {
	const actual = await vi.importActual<typeof import("@/lib/auth/repository")>(
		"@/lib/auth/repository",
	);
	return {
		...actual,
		updateUserUsername: (...args: unknown[]) => mockUpdateUserUsername(...args),
	};
});

import { PATCH } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};

describe("PATCH /api/profile/handle", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("returns 401 before rate limiting or parsing JSON", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest(
			"http://localhost:3000/api/profile/handle",
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: "{bad json",
			},
		);
		const response = await PATCH(request);

		expect(response.status).toBe(401);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockUpdateUserUsername).not.toHaveBeenCalled();
	});

	it("enforces userWrite rate limit with 429", async () => {
		mockUpdateUserUsername.mockResolvedValue("xX_name_Xx");
		const limit = RATE_LIMIT_SPECS.userWrite.limit;

		for (let i = 0; i < limit; i += 1) {
			const res = await PATCH(
				new NextRequest("http://localhost:3000/api/profile/handle", {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ username: "xX_name_Xx" }),
				}),
			);
			expect(res.status).toBe(200);
		}

		const blocked = await PATCH(
			new NextRequest("http://localhost:3000/api/profile/handle", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ username: "xX_name_Xx" }),
			}),
		);
		expect(blocked.status).toBe(429);
		expect(blocked.headers.get("Cache-Control")).toBe("no-store");
	});

	it("returns 400 on invalid JSON, bad handles, or extra fields", async () => {
		const badBodies = [
			"{bad json",
			JSON.stringify({}),
			JSON.stringify({ username: "ab" }),
			JSON.stringify({ username: "a".repeat(25) }),
			JSON.stringify({ username: "_leading" }),
			JSON.stringify({ username: "trailing-" }),
			JSON.stringify({ username: "has space" }),
			JSON.stringify({ username: "<script>x</script>" }),
			JSON.stringify({ username: "xX_name_Xx", userId: AUTH_USER.id }),
		];

		for (const body of badBodies) {
			const response = await PATCH(
				new NextRequest("http://localhost:3000/api/profile/handle", {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body,
				}),
			);
			expect(response.status).toBe(400);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
		}
		expect(mockUpdateUserUsername).not.toHaveBeenCalled();
	});

	it("returns 409 when the handle is already taken", async () => {
		mockUpdateUserUsername.mockRejectedValue(new UsernameTakenError());

		const response = await PATCH(
			new NextRequest("http://localhost:3000/api/profile/handle", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ username: "xX_taken_Xx" }),
			}),
		);

		expect(response.status).toBe(409);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.json()).toEqual({
			error: "That handle is already taken.",
		});
	});

	it("updates and returns trimmed handle with no-store", async () => {
		mockUpdateUserUsername.mockResolvedValue("xX_emo_08_Xx");

		const response = await PATCH(
			new NextRequest("http://localhost:3000/api/profile/handle", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ username: "  xX_emo_08_Xx  " }),
			}),
		);

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.json()).toEqual({ username: "xX_emo_08_Xx" });
		expect(mockUpdateUserUsername).toHaveBeenCalledWith(
			AUTH_USER.id,
			"xX_emo_08_Xx",
		);
	});

	it("returns generic 500 on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockUpdateUserUsername.mockRejectedValue(new Error("db down"));

		const response = await PATCH(
			new NextRequest("http://localhost:3000/api/profile/handle", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ username: "xX_name_Xx" }),
			}),
		);

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.json()).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
