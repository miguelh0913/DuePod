import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetSessionUser = vi.fn();

vi.mock("@/lib/auth/session", () => ({
	getSessionUser: () => mockGetSessionUser(),
}));

import { GET } from "./route";

const SAMPLE_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const },
};

describe("GET /api/auth/me", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("returns 401 with no-store when unauthenticated", async () => {
		mockGetSessionUser.mockResolvedValue(null);

		const response = await GET(
			new NextRequest("http://localhost:3000/api/auth/me"),
		);
		const body = await response.json();

		expect(response.status).toBe(401);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ error: "Unauthorized." });
	});

	it("returns 200 with user and no-store when authenticated", async () => {
		mockGetSessionUser.mockResolvedValue(SAMPLE_USER);

		const response = await GET(
			new NextRequest("http://localhost:3000/api/auth/me"),
		);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ user: SAMPLE_USER });
	});

	it("returns generic 500 with no-store on unexpected DB failure", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockGetSessionUser.mockRejectedValue(new Error("ECONNREFUSED 5432"));

		const response = await GET(
			new NextRequest("http://localhost:3000/api/auth/me"),
		);
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
