import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
	buildE2eSessionCookie,
	deleteE2eUserByEmail,
	getE2eSql,
	type SeededE2eSession,
	seedE2eUserWithSession,
} from "./helpers/db";

test.describe("Calendar .ics export", () => {
	let session: SeededE2eSession;

	test.beforeEach(async ({ context }) => {
		session = await seedE2eUserWithSession("calendar", {
			courseCode: "CHEM 202",
		});
		const sql = getE2eSql();
		const upcomingDue = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
		const survivedDue = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

		await sql`
			INSERT INTO deadlines (user_id, course_id, title, type, due_at, weight_pct, status)
			VALUES
				(${session.userId}, ${session.courseId}, ${"Exportable Exam"}, ${"exam"}, ${upcomingDue}, ${30}, ${"upcoming"}),
				(${session.userId}, ${session.courseId}, ${"Already Survived Lab"}, ${"lab"}, ${survivedDue}, ${10}, ${"survived"})
		`;

		await context.addCookies([buildE2eSessionCookie(session.sessionToken)]);
	});

	test.afterEach(async () => {
		await deleteE2eUserByEmail(session.email);
	});

	test("downloads RFC 5545 .ics containing upcoming deadlines and excluding survived items", async ({
		page,
		isMobile,
	}) => {
		await page.goto("/");
		await expect(
			page.getByRole("heading", { name: "Wall of Shame" }),
		).toBeVisible();

		const openBtn = isMobile
			? page.getByRole("button", {
					name: "Export calendar or manage live feed",
				})
			: page.getByRole("button", { name: "Export .ics" });
		await openBtn.click();
		const dialog = page.getByRole("dialog", { name: /Calendar Export/ });
		await expect(dialog).toBeVisible();

		const [download] = await Promise.all([
			page.waitForEvent("download"),
			dialog.getByRole("link", { name: "Download .ics" }).click(),
		]);

		expect(download.suggestedFilename()).toBe("duepod-deadlines.ics");
		const filePath = await download.path();
		expect(filePath).toBeTruthy();

		const content = readFileSync(filePath as string, "utf8");
		expect(content.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
		expect(content.endsWith("END:VCALENDAR\r\n")).toBe(true);
		expect(content.replaceAll("\r\n", "")).not.toContain("\n");

		const unfolded = content.replaceAll("\r\n ", "");
		expect(unfolded).toContain("BEGIN:VEVENT\r\n");
		expect(unfolded).toContain("SUMMARY:[CHEM 202] Exportable Exam\r\n");
		expect(unfolded).toContain("BEGIN:VALARM\r\n");
		expect(unfolded).toContain("TRIGGER:-P1D\r\n");
		expect(unfolded).not.toContain("Already Survived Lab");
		expect(unfolded).not.toContain(session.userId);
		expect(unfolded).not.toContain("syllabusKey");
		expect(unfolded).not.toContain("r2ObjectKey");
	});
});
