import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/auth/session";
import { CourseDeleteConflictError } from "@/lib/deadlines/repository";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";

const mockGetCurrentUser = vi.fn();
const mockUpdateCourse = vi.fn();
const mockDeleteCourse = vi.fn();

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

vi.mock("@/lib/deadlines/repository", async () => {
	const actual = await vi.importActual<
		typeof import("@/lib/deadlines/repository")
	>("@/lib/deadlines/repository");
	return {
		...actual,
		updateCourse: (...args: unknown[]) => mockUpdateCourse(...args),
		deleteCourse: (...args: unknown[]) => mockDeleteCourse(...args),
	};
});

import { DELETE, PATCH } from "./route";

const AUTH_USER = {
	id: "11111111-1111-4111-8111-111111111111",
	email: "student@mit.edu",
	username: "student_a1b2",
	themeConfig: { preset: "emo-dark" as const, scanlines: true },
};

const COURSE_ID = "33333333-3333-4333-8333-333333333333";

const SAMPLE_COURSE = {
	id: COURSE_ID,
	code: "CHEM 202",
	professor: "Dr. Bones",
	term: "Spring 2027",
};

function makeContext(id: string) {
	return { params: Promise.resolve({ id }) };
}

describe("/api/courses/[id]", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockGetCurrentUser.mockResolvedValue(AUTH_USER);
	});

	it("PATCH returns 401 before validating param UUID or body", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest(
			"http://localhost:3000/api/courses/not-a-uuid",
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: "{bad json",
			},
		);
		const response = await PATCH(request, makeContext("not-a-uuid"));

		expect(response.status).toBe(401);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockUpdateCourse).not.toHaveBeenCalled();
	});

	it("DELETE returns 401 before validating param UUID", async () => {
		mockGetCurrentUser.mockRejectedValue(new UnauthenticatedError());

		const request = new NextRequest(
			"http://localhost:3000/api/courses/not-a-uuid",
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext("not-a-uuid"));

		expect(response.status).toBe(401);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockDeleteCourse).not.toHaveBeenCalled();
	});

	it("PATCH returns 400 on invalid UUID, invalid JSON, empty object, or extra fields", async () => {
		const badUuidReq = new NextRequest(
			"http://localhost:3000/api/courses/bad-id",
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ code: "CHEM 202" }),
			},
		);
		expect((await PATCH(badUuidReq, makeContext("bad-id"))).status).toBe(400);

		const badBodies = [
			"{bad json",
			JSON.stringify({}),
			JSON.stringify({ code: "" }),
			JSON.stringify({ code: "CHEM 202", userId: AUTH_USER.id }),
			JSON.stringify({ code: "CHEM 202", syllabusKey: "hack.pdf" }),
		];

		for (const body of badBodies) {
			const request = new NextRequest(
				`http://localhost:3000/api/courses/${COURSE_ID}`,
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body,
				},
			);
			const response = await PATCH(request, makeContext(COURSE_ID));
			expect(response.status).toBe(400);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
		}

		expect(mockUpdateCourse).not.toHaveBeenCalled();
	});

	it("PATCH returns 200 clean DTO on valid update", async () => {
		mockUpdateCourse.mockResolvedValue(SAMPLE_COURSE);

		const request = new NextRequest(
			`http://localhost:3000/api/courses/${COURSE_ID}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ code: "CHEM 202", professor: "Dr. Bones" }),
			},
		);
		const response = await PATCH(request, makeContext(COURSE_ID));
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ course: SAMPLE_COURSE });
		expect(body.course).not.toHaveProperty("userId");
		expect(body.course).not.toHaveProperty("syllabusKey");
		expect(mockUpdateCourse).toHaveBeenCalledWith(AUTH_USER.id, COURSE_ID, {
			code: "CHEM 202",
			professor: "Dr. Bones",
		});
	});

	it("PATCH returns 404 for missing or cross-user course", async () => {
		mockUpdateCourse.mockResolvedValue(null);

		const request = new NextRequest(
			`http://localhost:3000/api/courses/${COURSE_ID}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ term: "Winter 2027" }),
			},
		);
		const response = await PATCH(request, makeContext(COURSE_ID));

		expect(response.status).toBe(404);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
	});

	it("PATCH returns generic 500 on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockUpdateCourse.mockRejectedValue(new Error("pg fatal"));

		const request = new NextRequest(
			`http://localhost:3000/api/courses/${COURSE_ID}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ term: "Winter 2027" }),
			},
		);
		const response = await PATCH(request, makeContext(COURSE_ID));
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});

	it("DELETE returns 400 on invalid UUID", async () => {
		const request = new NextRequest(
			"http://localhost:3000/api/courses/bad-uuid",
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext("bad-uuid"));

		expect(response.status).toBe(400);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(mockDeleteCourse).not.toHaveBeenCalled();
	});

	it("DELETE returns 404 when course is missing or belongs to another user", async () => {
		mockDeleteCourse.mockResolvedValue(false);

		const request = new NextRequest(
			`http://localhost:3000/api/courses/${COURSE_ID}`,
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext(COURSE_ID));

		expect(response.status).toBe(404);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
	});

	it("DELETE returns 409 when course still has deadlines or is the last course", async () => {
		mockDeleteCourse.mockRejectedValueOnce(
			new CourseDeleteConflictError(
				"has_deadlines",
				"Cannot delete a course that still has deadlines.",
			),
		);
		const first = await DELETE(
			new NextRequest(`http://localhost:3000/api/courses/${COURSE_ID}`, {
				method: "DELETE",
			}),
			makeContext(COURSE_ID),
		);
		expect(first.status).toBe(409);
		expect(first.headers.get("Cache-Control")).toBe("no-store");
		expect(await first.json()).toEqual({
			error: "Cannot delete a course that still has deadlines.",
			reason: "has_deadlines",
		});

		mockDeleteCourse.mockRejectedValueOnce(
			new CourseDeleteConflictError(
				"last_course",
				"Cannot delete your only course.",
			),
		);
		const second = await DELETE(
			new NextRequest(`http://localhost:3000/api/courses/${COURSE_ID}`, {
				method: "DELETE",
			}),
			makeContext(COURSE_ID),
		);
		expect(second.status).toBe(409);
		expect(await second.json()).toEqual({
			error: "Cannot delete your only course.",
			reason: "last_course",
		});
	});

	it("DELETE returns 204 with no-store when deleted", async () => {
		mockDeleteCourse.mockResolvedValue(true);

		const request = new NextRequest(
			`http://localhost:3000/api/courses/${COURSE_ID}`,
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext(COURSE_ID));

		expect(response.status).toBe(204);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.text()).toBe("");
		expect(mockDeleteCourse).toHaveBeenCalledWith(AUTH_USER.id, COURSE_ID);
	});

	it("DELETE returns generic 500 on unexpected DB error", async () => {
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockDeleteCourse.mockRejectedValue(new Error("db reset"));

		const request = new NextRequest(
			`http://localhost:3000/api/courses/${COURSE_ID}`,
			{ method: "DELETE" },
		);
		const response = await DELETE(request, makeContext(COURSE_ID));
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ error: "Internal server error." });
		consoleSpy.mockRestore();
	});
});
