import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { deleteE2eUserByEmail, E2E_EMAIL_DOMAIN } from "./helpers/db";
import { waitForOtpCode } from "./helpers/otp";

test.describe("Auth & session lifecycle", () => {
	test("gates unauthenticated access, completes .edu OTP flow, persists across reload, and logs out", async ({
		page,
		isMobile,
	}) => {
		const email = `auth-${isMobile ? "mob" : "desk"}-${randomBytes(3).toString("hex")}${E2E_EMAIL_DOMAIN}`;

		try {
			await page.goto("/");

			// Unauthenticated users are gated to the AuthPanel.
			await expect(
				page.getByRole("heading", { name: "Sign in with your .edu email" }),
			).toBeVisible();

			// Request OTP code through the real UI & backend route.
			const requestedAt = Date.now() - 250;
			await page.getByLabel("Campus email (.edu)").fill(email);
			await page
				.getByRole("button", { name: "Send verification code" })
				.click();

			await expect(page.getByLabel("6-digit code")).toBeVisible();

			// Retrieve real OTP logged by the dev mailer (captured atomically by e2e-server.mjs).
			const code = await waitForOtpCode(email, requestedAt);
			expect(code).toMatch(/^\d{6}$/);

			// Verify OTP and enter the DuePod dashboard.
			await page.getByLabel("6-digit code").fill(code);
			await page.getByRole("button", { name: "Verify and sign in" }).click();

			await expect(
				page.getByRole("heading", { name: "Wall of Shame" }),
			).toBeVisible();

			// Session cookie persists across full reload.
			await page.reload();
			await expect(
				page.getByRole("heading", { name: "Wall of Shame" }),
			).toBeVisible();

			// Logout revokes session and re-gates to AuthPanel.
			await page
				.getByRole("button", { name: isMobile ? "Out" : "Sign out" })
				.click();
			await expect(
				page.getByRole("heading", { name: "Sign in with your .edu email" }),
			).toBeVisible();

			// Reload stays unauthenticated.
			await page.reload();
			await expect(
				page.getByRole("heading", { name: "Sign in with your .edu email" }),
			).toBeVisible();
		} finally {
			await deleteE2eUserByEmail(email);
		}
	});
});
