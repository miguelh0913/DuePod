import { expect, test } from "@playwright/test";
import {
	buildE2eSessionCookie,
	deleteE2eUserByEmail,
	type SeededE2eSession,
	seedE2eUserWithSession,
} from "./helpers/db";

function toDatetimeLocalValue(hoursAhead: number): string {
	const date = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
	const offsetMs = date.getTimezoneOffset() * 60 * 1000;
	return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

test.describe("Core flows: courses, deadlines, mood engine, views & themes", () => {
	let session: SeededE2eSession;

	test.beforeEach(async ({ context }) => {
		session = await seedE2eUserWithSession("core", {
			courseCode: "GENERAL",
		});
		await context.addCookies([buildE2eSessionCookie(session.sessionToken)]);
	});

	test.afterEach(async () => {
		await deleteE2eUserByEmail(session.email);
	});

	test("manages courses, deadlines, mood updates, 409 delete guard, Hall of Fame, and Y2K theme persistence", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(
			page.getByRole("heading", { name: "Wall of Shame" }),
		).toBeVisible();

		// Starts Chill at 0%.
		await expect(page.getByText(/Chill · 0%/)).toBeVisible();

		// Create a course in Courses Manager.
		const desktopNav = page.getByRole("navigation", { name: "DuePod views" });
		await desktopNav.getByRole("button", { name: /Courses/i }).click();
		await expect(
			page.getByRole("heading", { name: "Courses Manager" }),
		).toBeVisible();

		await page.getByLabel("Code *").fill("ORGO 201");
		await page.getByLabel("Professor").fill("Dr. Skeleton");
		await page.getByLabel("Term").fill("Fall 2026");
		await page.getByRole("button", { name: "Add course" }).click();
		await expect(page.getByText("ORGO 201", { exact: true })).toBeVisible();

		// Edit course metadata and save.
		await page.getByRole("button", { name: "Edit ORGO 201" }).click();
		await page.getByLabel("Edit professor for ORGO 201").fill("Dr. Updated");
		await page.getByRole("button", { name: "Save" }).click();
		await expect(page.getByText("Dr. Updated")).toBeVisible();

		// Switch back to Wall of Shame and create a high-weight urgent deadline.
		await desktopNav.getByRole("button", { name: /Wall of Shame/i }).click();
		await page.getByRole("button", { name: "+ Add deadline" }).click();
		await page.getByLabel("Title").fill("Organic Chemistry Midterm");
		await page.getByLabel("Course").selectOption({ label: "ORGO 201" });
		await page.getByLabel("Type").selectOption("exam");
		await page.getByLabel("Due date").fill(toDatetimeLocalValue(12));
		await page.getByLabel("Weight (%)").fill("50");
		await page.getByRole("button", { name: "Create deadline" }).click();

		await expect(
			page.getByText("Organic Chemistry Midterm", { exact: true }),
		).toBeVisible();
		// Mood Engine should escalate off Chill (0%).
		await expect(
			page.getByText(/(?:Sweating|Full Panic!!) · \d+%/),
		).toBeVisible();

		// Attempting to delete a course with active deadlines shows 409 error.
		await desktopNav.getByRole("button", { name: /Courses/i }).click();
		await page.getByRole("button", { name: "Delete ORGO 201" }).click();
		await expect(page.getByRole("main").getByRole("alert")).toContainText(
			"Cannot delete a course that still has deadlines",
		);

		// Mark deadline Survived -> moves to Hall of Fame and mood returns to Chill.
		await desktopNav.getByRole("button", { name: /Wall of Shame/i }).click();
		await page
			.getByRole("button", { name: "Mark Organic Chemistry Midterm survived" })
			.click();
		await expect(page.getByText(/Chill · 0%/)).toBeVisible();

		await desktopNav.getByRole("button", { name: /Hall of Fame/i }).click();
		await expect(
			page.getByRole("heading", { name: "Hall of Fame" }),
		).toBeVisible();
		await expect(
			page.getByText("Organic Chemistry Midterm", { exact: true }),
		).toBeVisible();
		await expect(page.getByText("50%").first()).toBeVisible();

		// Restore back to Wall of Shame, then delete it.
		await page
			.getByRole("button", {
				name: "Restore Organic Chemistry Midterm to upcoming",
			})
			.click();
		await desktopNav.getByRole("button", { name: /Wall of Shame/i }).click();
		await expect(
			page.getByText("Organic Chemistry Midterm", { exact: true }),
		).toBeVisible();
		await page
			.getByRole("button", { name: "Edit Organic Chemistry Midterm" })
			.click();
		const editForm = page.getByRole("form", {
			name: "Edit Organic Chemistry Midterm",
		});
		await editForm
			.getByLabel("Title")
			.fill("Organic Chemistry Midterm Revised");
		await editForm.getByRole("button", { name: "Save" }).click();
		await expect(
			page.getByText("Organic Chemistry Midterm Revised"),
		).toBeVisible();

		await page
			.getByRole("button", { name: "Delete Organic Chemistry Midterm Revised" })
			.click();
		await expect(page.getByText("ZERO UPCOMING TRAUMA")).toBeVisible();
		await expect(page.getByText(/Chill · 0%/)).toBeVisible();
		await page.getByRole("button", { name: "Undo", exact: true }).click();
		await expect(
			page.getByText("Organic Chemistry Midterm Revised", { exact: true }),
		).toBeVisible();
		await page
			.getByRole("button", { name: "Delete Organic Chemistry Midterm Revised" })
			.click();
		await page
			.getByRole("button", { name: "Dismiss undo notification" })
			.click();
		await expect(page.getByText("ZERO UPCOMING TRAUMA")).toBeVisible();
		await page.reload();
		await expect(page.getByText("ZERO UPCOMING TRAUMA")).toBeVisible();

		// Y2K Aero theme preset and custom handle persist across reload.
		const customHandle = `xX_${session.username.slice(-6)}_Xx`;
		const desktopSidebar = page.locator("aside");
		await desktopSidebar.getByRole("button", { name: "Edit handle" }).click();
		await desktopSidebar.getByLabel("Handle").fill(customHandle);
		await desktopSidebar.getByRole("button", { name: "Save" }).click();
		await expect(
			desktopSidebar.getByText(customHandle, { exact: true }),
		).toBeVisible();

		await page.getByRole("button", { name: "Use Meadow Mint theme" }).click();
		await expect(page.locator("[data-theme='neon-lime']")).toBeVisible();

		await page.reload();
		await expect(
			desktopSidebar.getByText(customHandle, { exact: true }),
		).toBeVisible();
		await expect(page.locator("[data-theme='neon-lime']")).toBeVisible();

		const moreBtn = desktopSidebar.getByRole("button", {
			name: "Open more skins library",
		});
		await moreBtn.click();
		const skinDialog = page.getByRole("dialog", { name: /Skin Library/ });
		await expect(skinDialog).toBeVisible();
		await skinDialog
			.getByRole("button", { name: /^Apply Metalheart skin/ })
			.click();
		await expect(page.locator("[data-theme='metalheart']")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(skinDialog).toBeHidden();
		await expect(moreBtn).toBeFocused();
		await expect(moreBtn).toHaveAttribute("data-active", "true");

		await page.reload();
		await expect(page.locator("[data-theme='metalheart']")).toBeVisible();
		await expect(
			desktopSidebar.getByRole("button", { name: "Open more skins library" }),
		).toHaveAttribute("data-active", "true");
	});
});
