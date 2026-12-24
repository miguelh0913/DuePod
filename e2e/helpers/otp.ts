import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const OTP_FILE_PATH = path.join(
	process.cwd(),
	".local-uploads",
	"e2e-otps.json",
);

interface OtpEntry {
	code: string;
	recordedAt: number;
}

export async function waitForOtpCode(
	email: string,
	afterTimestampMs: number,
	timeoutMs = 15_000,
): Promise<string> {
	const normalized = email.trim().toLowerCase();
	const deadline = Date.now() + timeoutMs;

	while (Date.now() < deadline) {
		if (existsSync(OTP_FILE_PATH)) {
			try {
				const raw = readFileSync(OTP_FILE_PATH, "utf8");
				const parsed = JSON.parse(raw) as Record<string, OtpEntry>;
				const entry = parsed[normalized];
				if (entry && entry.recordedAt >= afterTimestampMs && entry.code) {
					return entry.code;
				}
			} catch {
				// Retry if file is mid-replace (rare on atomic rename).
			}
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}

	throw new Error(
		`Timed out waiting for E2E OTP code for ${normalized} in ${OTP_FILE_PATH}.`,
	);
}
