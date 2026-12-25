import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
	GetObjectCommand,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
	MAX_SYLLABUS_SIZE_BYTES,
	PRESIGN_EXPIRES_IN_SECONDS,
} from "@/lib/syllabi/validation";

const SYLLABUS_KEY_REGEX =
	/^syllabi\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/i;

export class SyllabusObjectNotFoundError extends Error {
	constructor() {
		super("Uploaded syllabus file was not found.");
		this.name = "SyllabusObjectNotFoundError";
	}
}

export class SyllabusTooLargeError extends Error {
	constructor(maxBytes: number = MAX_SYLLABUS_SIZE_BYTES) {
		super(`Uploaded syllabus exceeds the ${maxBytes}-byte size limit.`);
		this.name = "SyllabusTooLargeError";
	}
}

export interface R2Config {
	endpoint: string;
	region: string;
	forcePathStyle: boolean;
	accessKeyId: string;
	secretAccessKey: string;
	bucketName: string;
}

export interface PresignedUploadResult {
	uploadUrl: string;
	expiresInSeconds: number;
	requiredHeaders: { "Content-Type": "application/pdf" };
}

function readTrimmedEnv(name: string): string {
	return process.env[name]?.trim() ?? "";
}

export function isR2Configured(): boolean {
	const hasCredentials = Boolean(
		readTrimmedEnv("R2_ACCESS_KEY_ID") &&
			readTrimmedEnv("R2_SECRET_ACCESS_KEY") &&
			readTrimmedEnv("R2_BUCKET_NAME"),
	);
	const hasEndpoint = Boolean(
		readTrimmedEnv("R2_ENDPOINT") || readTrimmedEnv("R2_ACCOUNT_ID"),
	);
	return hasCredentials && hasEndpoint;
}

export function isLocalStorageEnabled(): boolean {
	return process.env.NODE_ENV !== "production" && !isR2Configured();
}

export function getR2Config(): R2Config {
	const accountId = readTrimmedEnv("R2_ACCOUNT_ID");
	const explicitEndpoint = readTrimmedEnv("R2_ENDPOINT");
	const region = readTrimmedEnv("R2_REGION") || "auto";
	const forcePathStyleRaw = readTrimmedEnv("R2_FORCE_PATH_STYLE").toLowerCase();
	const forcePathStyle =
		forcePathStyleRaw === "true" || forcePathStyleRaw === "1";
	const accessKeyId = readTrimmedEnv("R2_ACCESS_KEY_ID");
	const secretAccessKey = readTrimmedEnv("R2_SECRET_ACCESS_KEY");
	const bucketName = readTrimmedEnv("R2_BUCKET_NAME");

	const missing: string[] = [];
	if (!explicitEndpoint && !accountId) {
		missing.push("R2_ACCOUNT_ID (or R2_ENDPOINT)");
	}
	if (!accessKeyId) {
		missing.push("R2_ACCESS_KEY_ID");
	}
	if (!secretAccessKey) {
		missing.push("R2_SECRET_ACCESS_KEY");
	}
	if (!bucketName) {
		missing.push("R2_BUCKET_NAME");
	}

	if (missing.length > 0) {
		throw new Error(
			`Cloudflare R2 storage is not configured (missing: ${missing.join(", ")}).`,
		);
	}

	return {
		endpoint:
			explicitEndpoint || `https://${accountId}.r2.cloudflarestorage.com`,
		region,
		forcePathStyle,
		accessKeyId,
		secretAccessKey,
		bucketName,
	};
}

function createR2Client(config: R2Config): S3Client {
	return new S3Client({
		region: config.region,
		endpoint: config.endpoint,
		forcePathStyle: config.forcePathStyle,
		credentials: {
			accessKeyId: config.accessKeyId,
			secretAccessKey: config.secretAccessKey,
		},
	});
}

export function getLocalUploadBaseDir(): string {
	const configured = readTrimmedEnv("LOCAL_UPLOAD_DIR");
	return path.resolve(
		/*turbopackIgnore: true*/ configured ||
			path.join(process.cwd(), ".local-uploads"),
	);
}

export function assertValidSyllabusObjectKey(key: string): void {
	if (!SYLLABUS_KEY_REGEX.test(key)) {
		throw new Error("Invalid syllabus storage key.");
	}
}

export function resolveLocalSyllabusPath(
	key: string,
	baseDir: string = getLocalUploadBaseDir(),
): string {
	assertValidSyllabusObjectKey(key);
	const resolvedBaseDir = path.resolve(/*turbopackIgnore: true*/ baseDir);
	const resolvedPath = path.resolve(resolvedBaseDir, key);
	if (!resolvedPath.startsWith(resolvedBaseDir + path.sep)) {
		throw new Error("Storage path escapes base directory.");
	}
	return resolvedPath;
}

export function generateSyllabusObjectKey(userId: string): string {
	const key = `syllabi/${userId}/${randomUUID()}.pdf`;
	assertValidSyllabusObjectKey(key);
	return key;
}

export async function createPresignedSyllabusUpload(params: {
	jobId: string;
	key: string;
	sizeBytes: number;
}): Promise<PresignedUploadResult> {
	assertValidSyllabusObjectKey(params.key);

	if (process.env.NODE_ENV === "production" || isR2Configured()) {
		const config = getR2Config();
		const client = createR2Client(config);
		const command = new PutObjectCommand({
			Bucket: config.bucketName,
			Key: params.key,
			ContentType: "application/pdf",
			ContentLength: params.sizeBytes,
		});
		const uploadUrl = await getSignedUrl(client, command, {
			expiresIn: PRESIGN_EXPIRES_IN_SECONDS,
		});

		return {
			uploadUrl,
			expiresInSeconds: PRESIGN_EXPIRES_IN_SECONDS,
			requiredHeaders: { "Content-Type": "application/pdf" },
		};
	}

	return {
		uploadUrl: `/api/syllabi/${params.jobId}/upload`,
		expiresInSeconds: PRESIGN_EXPIRES_IN_SECONDS,
		requiredHeaders: { "Content-Type": "application/pdf" },
	};
}

export async function writeLocalSyllabusBytes(
	key: string,
	bytes: Uint8Array,
	baseDir?: string,
): Promise<void> {
	if (!isLocalStorageEnabled()) {
		throw new Error(
			"Local syllabus storage is disabled in production or when R2 is configured.",
		);
	}
	const targetPath = resolveLocalSyllabusPath(key, baseDir);
	await mkdir(path.dirname(targetPath), { recursive: true });
	await writeFile(targetPath, bytes);
}

async function readStreamBounded(
	stream: AsyncIterable<Uint8Array>,
	maxBytes: number,
): Promise<Uint8Array> {
	const chunks: Uint8Array[] = [];
	let total = 0;

	for await (const chunk of stream) {
		total += chunk.byteLength;
		if (total > maxBytes) {
			throw new SyllabusTooLargeError(maxBytes);
		}
		chunks.push(chunk);
	}

	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
}

export async function readSyllabusBytesBounded(
	key: string,
	maxBytes: number = MAX_SYLLABUS_SIZE_BYTES,
	baseDir?: string,
): Promise<Uint8Array> {
	assertValidSyllabusObjectKey(key);

	if (process.env.NODE_ENV === "production" || isR2Configured()) {
		const config = getR2Config();
		const client = createR2Client(config);

		try {
			const response = await client.send(
				new GetObjectCommand({
					Bucket: config.bucketName,
					Key: key,
				}),
			);

			if (
				typeof response.ContentLength === "number" &&
				response.ContentLength > maxBytes
			) {
				throw new SyllabusTooLargeError(maxBytes);
			}

			if (!response.Body) {
				throw new SyllabusObjectNotFoundError();
			}

			return await readStreamBounded(
				response.Body as AsyncIterable<Uint8Array>,
				maxBytes,
			);
		} catch (error) {
			if (
				error instanceof SyllabusObjectNotFoundError ||
				error instanceof SyllabusTooLargeError
			) {
				throw error;
			}
			const errName =
				error && typeof error === "object" && "name" in error
					? String((error as { name?: unknown }).name)
					: "";
			if (errName === "NoSuchKey" || errName === "NotFound") {
				throw new SyllabusObjectNotFoundError();
			}
			throw error;
		}
	}

	const targetPath = resolveLocalSyllabusPath(key, baseDir);
	try {
		const info = await stat(/*turbopackIgnore: true*/ targetPath);
		if (info.size > maxBytes) {
			throw new SyllabusTooLargeError(maxBytes);
		}
		const content = await readFile(/*turbopackIgnore: true*/ targetPath);
		if (content.byteLength > maxBytes) {
			throw new SyllabusTooLargeError(maxBytes);
		}
		return new Uint8Array(content);
	} catch (error) {
		if (error instanceof SyllabusTooLargeError) {
			throw error;
		}
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			(error as { code?: unknown }).code === "ENOENT"
		) {
			throw new SyllabusObjectNotFoundError();
		}
		throw error;
	}
}
