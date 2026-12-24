import { rmSync } from "node:fs";
import path from "node:path";
import { cleanupE2eUsers, closeE2eDb } from "../helpers/db";

const ROOT_DIR = process.cwd();
const E2E_UPLOAD_DIR = path.join(ROOT_DIR, ".local-uploads", "e2e");
const E2E_OTP_FILE = path.join(ROOT_DIR, ".local-uploads", "e2e-otps.json");

export default async function globalTeardown() {
	try {
		await cleanupE2eUsers();
	} catch (error) {
		console.warn("[e2e-teardown] Could not clean E2E users:", error);
	} finally {
		await closeE2eDb();
	}

	rmSync(E2E_UPLOAD_DIR, { recursive: true, force: true });
	rmSync(E2E_OTP_FILE, { force: true });
}
