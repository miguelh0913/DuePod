import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
	buildE2eSessionCookie,
	deleteE2eUserByEmail,
	getE2eSql,
	type SeededE2eSession,
	seedE2eUserWithSession,
} from "./helpers/db";

test.describe("Handheld MP3-player mobile shell", () => {
	let session: SeededE2eSession;

	test.beforeEach(async ({ context }) => {
		session = await seedE2eUserWithSession("mobile", {
			courseCode: "MUS 101",
		});
		const sql = getE2eSql();
		const dueAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
		await sql`
			INSERT INTO deadlines (user_id, course_id, title, type, due_at, weight_pct, status)
			VALUES (${session.userId}, ${session.courseId}, ${"Vinyl Mixing Lab"}, ${"lab"}, ${dueAt}, ${20}, ${"upcoming"})
		`;
		await context.addCookies([buildE2eSessionCookie(session.sessionToken)]);
	});

	test.afterEach(async () => {
		await deleteE2eUserByEmail(session.email);
	});

	test("renders all views without horizontal overflow, supports click-wheel actions, and exports .ics", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(page.getByText("Vinyl Mixing Lab")).toBeVisible();
		await page.screenshot({
			path: "test-results/aero-mobile-shame.png",
			fullPage: false,
		});

		const assertNoOverflow = async (viewLabel: string) => {
			const dims = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				clientWidth: document.documentElement.clientWidth,
			}));
			expect(
				dims.scrollWidth,
				`Horizontal overflow on ${viewLabel}`,
			).toBeLessThanOrEqual(dims.clientWidth);
		};

		await assertNoOverflow("Wall of Shame");

		// Trigger .ics export from the mobile shell header.
		await page
			.getByRole("button", { name: "Export calendar or manage live feed" })
			.click();
		const calDialog = page.getByRole("dialog", { name: /Calendar Export/ });
		await expect(calDialog).toBeVisible();
		const [download] = await Promise.all([
			page.waitForEvent("download"),
			calDialog.getByRole("link", { name: "Download .ics" }).click(),
		]);
		await calDialog.getByRole("button", { name: "Done" }).click();
		expect(download.suggestedFilename()).toBe("duepod-deadlines.ics");
		const icsPath = await download.path();
		const icsContent = readFileSync(icsPath as string, "utf8").replaceAll(
			"\r\n ",
			"",
		);
		expect(icsContent).toContain("SUMMARY:[MUS 101] Vinyl Mixing Lab\r\n");

		// Walk views via ClickWheel MENU button and verify zero horizontal overflow on each.
		const menuButton = page.getByRole("button", {
			name: "Cycle active view (Menu)",
		});
		await menuButton.click();
		await expect(
			page.getByRole("heading", { name: "Hall of Fame" }),
		).toBeVisible();
		await assertNoOverflow("Hall of Fame");

		await menuButton.click();
		await expect(
			page.getByRole("heading", { name: "Courses Manager" }),
		).toBeVisible();
		await assertNoOverflow("Courses Manager");

		await menuButton.click();
		await expect(
			page.getByRole("heading", { name: "Import Syllabus PDF" }),
		).toBeVisible();
		await assertNoOverflow("Syllabus PDF");

		await menuButton.click();
		await expect(
			page.getByRole("heading", { name: "MP3 Jukebox" }),
		).toBeVisible();
		await assertNoOverflow("MP3 Jukebox");

		// Wrap back to Wall of Shame and mark the selected item survived via center OK button.
		await menuButton.click();
		await expect(
			page.getByRole("heading", { name: "Wall of Shame" }),
		).toBeVisible();
		await page
			.getByRole("button", { name: "Mark Vinyl Mixing Lab survived" })
			.filter({ hasText: "OK" })
			.click();
		await expect(page.getByText("ZERO UPCOMING TRAUMA")).toBeVisible();

		// Switch to Hall of Fame via click-wheel bottom button and confirm it moved.
		await page.getByRole("button", { name: "FAME", exact: true }).click();
		await expect(
			page.getByText("Vinyl Mixing Lab", { exact: true }),
		).toBeVisible();
	});
});
