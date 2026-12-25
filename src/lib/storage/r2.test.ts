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
	"R2_REGION",
	"R2_FORCE_PATH_STYLE",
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

	it("supports path-style S3 endpoints such as Neon Object Storage", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv(
			"R2_ENDPOINT",
			"https://br-example.storage.us-east-1.aws.neon.tech",
		);
		vi.stubEnv("R2_REGION", "us-east-1");
		vi.stubEnv("R2_FORCE_PATH_STYLE", "true");
		vi.stubEnv("R2_ACCESS_KEY_ID", "test-key-id");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "test-secret");
		vi.stubEnv("R2_BUCKET_NAME", "duepod-syllabi");

		const key = generateSyllabusObjectKey(USER_ID);
		const presign = await createPresignedSyllabusUpload({
			jobId: JOB_ID,
			key,
			sizeBytes: 1024,
		});

		const parsed = new URL(presign.uploadUrl);
		expect(parsed.origin).toBe(
			"https://br-example.storage.us-east-1.aws.neon.tech",
		);
		expect(parsed.pathname).toBe(`/duepod-syllabi/${key}`);
	});
});
