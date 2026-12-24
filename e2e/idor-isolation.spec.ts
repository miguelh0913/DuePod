import { expect, test } from "@playwright/test";
import {
	buildE2eSessionCookie,
	deleteE2eUserByEmail,
	getE2eSql,
	type SeededE2eSession,
	seedE2eUserWithSession,
} from "./helpers/db";

test.describe("Multi-user IDOR isolation", () => {
	let userA: SeededE2eSession;
	let userB: SeededE2eSession;
	let userADeadlineId: string;

	test.beforeEach(async () => {
		userA = await seedE2eUserWithSession("idor-a", {
			courseCode: "SECRET 404",
		});
		userB = await seedE2eUserWithSession("idor-b", {
			courseCode: "PUBLIC 101",
		});

		const sql = getE2eSql();
		const dueAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
		const [deadline] = await sql<{ id: string }[]>`
			INSERT INTO deadlines (user_id, course_id, title, type, due_at, weight_pct, status)
			VALUES (${userA.userId}, ${userA.courseId}, ${"User A Confidential Exam"}, ${"exam"}, ${dueAt}, ${40}, ${"upcoming"})
			RETURNING id
		`;
		if (!deadline) {
			throw new Error("Failed to seed User A deadline.");
		}
		userADeadlineId = deadline.id;
	});

	test.afterEach(async () => {
		await deleteE2eUserByEmail(userA.email);
		await deleteE2eUserByEmail(userB.email);
	});

	test("prevents User B from viewing, mutating, deleting, or exporting User A resources", async ({
		browser,
	}) => {
		const contextA = await browser.newContext();
		const contextB = await browser.newContext();

		try {
			await contextA.addCookies([buildE2eSessionCookie(userA.sessionToken)]);
			await contextB.addCookies([buildE2eSessionCookie(userB.sessionToken)]);

			const pageA = await contextA.newPage();
			const pageB = await contextB.newPage();

			// User A sees their own deadline.
			await pageA.goto("/");
			await expect(pageA.getByText("User A Confidential Exam")).toBeVisible();

			// User B cannot see User A's deadline in UI.
			await pageB.goto("/");
			await expect(
				pageB.getByRole("heading", { name: "Wall of Shame" }),
			).toBeVisible();
			await expect(
				pageB.getByText("User A Confidential Exam"),
			).not.toBeVisible();
			await expect(pageB.getByText("ZERO UPCOMING TRAUMA")).toBeVisible();

			// Cross-user API mutations and filtered calendar export must all return 404.
			const patchCourseRes = await contextB.request.patch(
				`/api/courses/${userA.courseId}`,
				{ data: { code: "PWNED 999" } },
			);
			expect(patchCourseRes.status()).toBe(404);

			const deleteCourseRes = await contextB.request.delete(
				`/api/courses/${userA.courseId}`,
			);
			expect(deleteCourseRes.status()).toBe(404);

			const patchDeadlineRes = await contextB.request.patch(
				`/api/deadlines/${userADeadlineId}`,
				{ data: { status: "survived" } },
			);
			expect(patchDeadlineRes.status()).toBe(404);

			const deleteDeadlineRes = await contextB.request.delete(
				`/api/deadlines/${userADeadlineId}`,
			);
			expect(deleteDeadlineRes.status()).toBe(404);

			const exportFilteredRes = await contextB.request.get(
				`/api/calendar/export.ics?courseId=${userA.courseId}`,
			);
			expect(exportFilteredRes.status()).toBe(404);

			// User B's unfiltered .ics export must contain zero events from User A.
			const exportOwnRes = await contextB.request.get(
				"/api/calendar/export.ics",
			);
			expect(exportOwnRes.status()).toBe(200);
			const icsB = await exportOwnRes.text();
			expect(icsB).toContain("BEGIN:VCALENDAR\r\n");
			expect(icsB).not.toContain("User A Confidential Exam");
			expect(icsB).not.toContain(`deadline-${userADeadlineId}@duepod.app`);
		} finally {
			await contextA.close();
			await contextB.close();
		}
	});
});
