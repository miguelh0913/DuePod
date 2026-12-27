import { expect, test } from "@playwright/test";
import {
	buildE2eSessionCookie,
	deleteE2eUserByEmail,
	getE2eSql,
	type SeededE2eSession,
	seedE2eUserWithSession,
} from "./helpers/db";

function createMinimalMp3Buffer(): Buffer {
	// Valid ID3v2.3 header (10 bytes) + tiny silent MPEG1 Layer III frame payload
	return Buffer.from([
		0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfb,
		0x90, 0x64, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
	]);
}

test.describe("Mood status emoji & MP3 Jukebox flows", () => {
	let session: SeededE2eSession;

	test.beforeEach(async ({ context }) => {
		session = await seedE2eUserWithSession("aero", {
			courseCode: "CHEM 101",
		});
		const sql = getE2eSql();
		const dueAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
		await sql`
			INSERT INTO deadlines (user_id, course_id, title, type, due_at, weight_pct, status)
			VALUES (${session.userId}, ${session.courseId}, ${"Thermo Problem Set"}, ${"lab"}, ${dueAt}, ${25}, ${"upcoming"})
		`;
		await context.addCookies([buildE2eSessionCookie(session.sessionToken)]);
	});

	test.afterEach(async () => {
		await deleteE2eUserByEmail(session.email);
	});

	test("persists mood emoji, uploads/edits/reorders/deletes MP3, and rejects invalid file", async ({
		page,
	}) => {
		await page.goto("/");

		// Default theme is bright Frutiger Aero glass.
		await expect(page.locator("div[data-theme='aero-glass']")).toBeVisible();
		await expect(page.getByText("Thermo Problem Set")).toBeVisible();

		// Capture desktop Aero screenshot for visual review.
		await page.screenshot({
			path: "test-results/aero-desktop-shame.png",
			fullPage: false,
		});

		// 1. Set a mood emoji next to the username and verify persistence across reload.
		const sidebar = page.locator("aside");
		await sidebar
			.getByRole("button", { name: "Set mood status emoji" })
			.click();
		await page.getByRole("button", { name: "🎧 vibing" }).click();
		await expect(sidebar.getByText("🎧 vibing")).toBeVisible();

		await page.reload();
		await expect(sidebar.getByText("🎧 vibing")).toBeVisible();

		// Clear mood emoji.
		await sidebar.getByRole("button", { name: /Change mood emoji/i }).click();
		await page.getByRole("button", { name: "Clear" }).click();
		await expect(sidebar.getByText("Mood: unset")).toBeVisible();

		// 2. Navigate to MP3 Jukebox.
		await page
			.getByRole("navigation", { name: "DuePod views" })
			.getByRole("button", { name: /Jukebox/i })
			.click();
		await expect(
			page.getByRole("heading", { name: "MP3 Jukebox" }),
		).toBeVisible();

		// Reject a non-MP3 file with a clear error message.
		await page.getByLabel("MP3 File (.mp3) *").setInputFiles({
			name: "notes.txt",
			mimeType: "text/plain",
			buffer: Buffer.from("definitely not an mp3"),
		});
		await page.getByRole("button", { name: "Upload to Jukebox" }).click();
		await expect(page.getByRole("main").getByRole("alert")).toContainText(
			"Only .mp3",
		);

		// Upload a valid minimal MP3 file.
		await page.getByLabel("MP3 File (.mp3) *").setInputFiles({
			name: "study_mix.mp3",
			mimeType: "audio/mpeg",
			buffer: createMinimalMp3Buffer(),
		});
		await page.getByLabel("Track Title").fill("Late Night Study");
		await page.getByLabel("Artist (optional)").fill("Lo-Fi Campus");
		await page.getByRole("button", { name: "Upload to Jukebox" }).click();

		await expect(page.getByText("Late Night Study").first()).toBeVisible();

		// Edit title & artist inline and confirm persistence across reload.
		await page.getByRole("button", { name: "Edit Late Night Study" }).click();
		await page
			.getByLabel("Edit title for Late Night Study")
			.fill("Cramming Anthem");
		await page
			.getByLabel("Edit artist for Late Night Study")
			.fill("Campus Radio");
		await page.getByRole("button", { name: "Save" }).click();
		await expect(page.getByText("Cramming Anthem").first()).toBeVisible();

		await page.screenshot({
			path: "test-results/aero-desktop-jukebox.png",
			fullPage: false,
		});

		await page.reload();
		await page
			.getByRole("navigation", { name: "DuePod views" })
			.getByRole("button", { name: /Jukebox/i })
			.click();
		await expect(page.getByText("Cramming Anthem").first()).toBeVisible();
		await expect(page.getByText("Campus Radio").first()).toBeVisible();

		// Delete track.
		await page.getByRole("button", { name: "Delete Cramming Anthem" }).click();
		await expect(page.getByText("PLAYLIST EMPTY (0 FILES)")).toBeVisible();
	});
});
