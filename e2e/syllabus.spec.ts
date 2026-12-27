import path from "node:path";
import { expect, test } from "@playwright/test";
import {
	buildE2eSessionCookie,
	deleteE2eUserByEmail,
	type SeededE2eSession,
	seedE2eUserWithSession,
} from "./helpers/db";

const VALID_PDF_PATH = path.join(
	process.cwd(),
	"e2e",
	"fixtures",
	"valid-syllabus.pdf",
);
const SCANNED_PDF_PATH = path.join(
	process.cwd(),
	"e2e",
	"fixtures",
	"scanned-empty.pdf",
);

test.describe("Syllabus PDF upload, local layout parse & batch import", () => {
	let session: SeededE2eSession;

	test.beforeEach(async ({ context }) => {
		session = await seedE2eUserWithSession("syllabus", {
			courseCode: "ORGO 201",
		});
		await context.addCookies([buildE2eSessionCookie(session.sessionToken)]);
	});

	test.afterEach(async () => {
		await deleteE2eUserByEmail(session.email);
	});

	test("uploads valid PDF, parses locally without AI, batch saves deadlines, and rejects scanned PDF", async ({
		page,
	}) => {
		await page.goto("/");
		const desktopNav = page.getByRole("navigation", { name: "DuePod views" });
		await desktopNav.getByRole("button", { name: /Syllabus PDF/i }).click();
		await expect(
			page.getByRole("heading", { name: "Import Syllabus PDF" }),
		).toBeVisible();

		// 1. Valid PDF upload -> local disk -> unpdf layout extraction -> deterministic parser -> review table -> batch save.
		await page
			.getByLabel("Syllabus PDF (max 10 MB)")
			.setInputFiles(VALID_PDF_PATH);
		await page.getByRole("button", { name: "Upload & parse" }).click();

		await expect(
			page.getByRole("heading", { name: "Review extracted deadlines (2)" }),
		).toBeVisible();
		await expect(
			page.getByRole("textbox", { name: "Deadline title" }).first(),
		).toHaveValue("Midterm Exam");
		await expect(
			page.getByRole("spinbutton", { name: "Weight percentage" }).first(),
		).toHaveValue("30");

		await page
			.getByRole("button", { name: "Confirm & save deadlines" })
			.click();

		// Redirects to Wall of Shame with real parsed deadlines rendered.
		await expect(
			page.getByRole("heading", { name: "Wall of Shame" }),
		).toBeVisible();
		await expect(page.getByText("Midterm Exam")).toBeVisible();
		await expect(page.getByText("Lab Report 1")).toBeVisible();

		// 2. Scanned/empty PDF shows clear user-facing rejection message.
		await desktopNav.getByRole("button", { name: /Syllabus PDF/i }).click();
		await page
			.getByLabel("Syllabus PDF (max 10 MB)")
			.setInputFiles(SCANNED_PDF_PATH);
		await page.getByRole("button", { name: "Upload & parse" }).click();

		await expect(page.getByRole("main").getByRole("alert")).toContainText(
			"PDF does not contain enough selectable text",
		);
	});
});
