import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createPresignedSyllabusUpload,
	generateSyllabusObjectKey,
	readSyllabusBytesBounded,
	resolveLocalSyllabusPath,
	SyllabusTooLargeError,
	writeLocalSyllabusBytes,
} from "./r2";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const JOB_ID = "22222222-2222-4222-8222-222222222222";

const R2_ENV_KEYS = [
	"R2_ACCOUNT_ID",
	"R2_ENDPOINT",
	"R2_ACCESS_KEY_ID",
	"R2_SECRET_ACCESS_KEY",
	"R2_BUCKET_NAME",
	"LOCAL_UPLOAD_DIR",
] as const;

describe("r2 storage adapter", () => {
	let tempDir: string;

	beforeEach(async () => {
		vi.unstubAllEnvs();
		for (const key of R2_ENV_KEYS) {
			delete process.env[key];
		}
		tempDir = await mkdtemp(path.join(os.tmpdir(), "duepod-r2-test-"));
	});

	afterEach(async () => {
		vi.unstubAllEnvs();
		await rm(tempDir, { recursive: true, force: true });
	});

	it("generates randomized user-scoped PDF object keys", () => {
		const key1 = generateSyllabusObjectKey(USER_ID);
		const key2 = generateSyllabusObjectKey(USER_ID);
		expect(key1).toMatch(
			new RegExp(`^syllabi/${USER_ID}/[0-9a-f-]{36}\\.pdf$`, "i"),
		);
		expect(key1).not.toBe(key2);
	});

	it("rejects invalid or path-traversal storage keys", () => {
		expect(() => resolveLocalSyllabusPath("../etc/passwd", tempDir)).toThrow();
		expect(() =>
			resolveLocalSyllabusPath(`syllabi/${USER_ID}/../../secret.pdf`, tempDir),
		).toThrow();
	});

	it("fails fast in production when R2 credentials are missing", async () => {
		vi.stubEnv("NODE_ENV", "production");
		const key = generateSyllabusObjectKey(USER_ID);

		await expect(
			createPresignedSyllabusUpload({
				jobId: JOB_ID,
				key,
				sizeBytes: 1024,
			}),
		).rejects.toThrow(/Cloudflare R2 storage is not configured/);
	});

	it("returns dev local upload target with only Content-Type requiredHeader", async () => {
		vi.stubEnv("NODE_ENV", "test");
		const key = generateSyllabusObjectKey(USER_ID);
		const presign = await createPresignedSyllabusUpload({
			jobId: JOB_ID,
			key,
			sizeBytes: 1024,
		});

		expect(presign.uploadUrl).toBe(`/api/syllabi/${JOB_ID}/upload`);
		expect(presign.requiredHeaders).toEqual({
			"Content-Type": "application/pdf",
		});
		expect(presign.requiredHeaders).not.toHaveProperty("Content-Length");
	});

	it("round-trips bytes in local dev storage and enforces maxBytes", async () => {
		vi.stubEnv("NODE_ENV", "test");
		const key = generateSyllabusObjectKey(USER_ID);
		const payload = new TextEncoder().encode("%PDF-1.7\nhello world");

		await writeLocalSyllabusBytes(key, payload, tempDir);
		const readBack = await readSyllabusBytesBounded(key, 1024, tempDir);
		expect(Array.from(readBack)).toEqual(Array.from(payload));

		await expect(readSyllabusBytesBounded(key, 5, tempDir)).rejects.toThrow(
			SyllabusTooLargeError,
		);
	});
});
