import "server-only";
import { randomUUID } from "node:crypto";
import {
	copyFile,
	mkdir,
	open,
	readFile,
	rename,
	stat,
	unlink,
	writeFile,
} from "node:fs/promises";
import path from "node:path";
import {
	CopyObjectCommand,
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
	MAX_SYLLABUS_SIZE_BYTES,
	PRESIGN_EXPIRES_IN_SECONDS,
} from "@/lib/syllabi/validation";
import {
	MAX_TRACK_SIZE_BYTES,
	TRACK_PRESIGN_EXPIRES_IN_SECONDS,
	TRACK_STREAM_EXPIRES_IN_SECONDS,
} from "@/lib/tracks/validation";

const SYLLABUS_KEY_REGEX =
	/^syllabi\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/i;

const TRACK_KEY_REGEX =
	/^tracks\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(?:verified\/)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp3$/i;

export class TrackRangeReadError extends Error {
	constructor() {
		super("Storage returned an unexpected range size while inspecting MP3.");
		this.name = "TrackRangeReadError";
	}
}

export class TrackPreconditionFailedError extends Error {
	constructor() {
		super("Uploaded audio track changed during verification. Please retry.");
		this.name = "TrackPreconditionFailedError";
	}
}

export class TrackObjectNotFoundError extends Error {
	constructor() {
		super("Uploaded audio track file was not found.");
		this.name = "TrackObjectNotFoundError";
	}
}

export class TrackTooLargeError extends Error {
	constructor(maxBytes: number = MAX_TRACK_SIZE_BYTES) {
		super(`Uploaded MP3 exceeds the ${maxBytes}-byte size limit.`);
		this.name = "TrackTooLargeError";
	}
}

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

	const endpoint =
		explicitEndpoint || `https://${accountId}.r2.cloudflarestorage.com`;
	if (process.env.NODE_ENV === "production") {
		let parsed: URL;
		try {
			parsed = new URL(endpoint);
		} catch {
			throw new Error("R2_ENDPOINT must be a valid HTTPS URL in production.");
		}
		if (parsed.protocol !== "https:") {
			throw new Error("R2_ENDPOINT must use HTTPS in production.");
		}
	}

	return {
		endpoint,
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
	onTooLarge: (limit: number) => Error = (limit) =>
		new SyllabusTooLargeError(limit),
): Promise<Uint8Array> {
	const chunks: Uint8Array[] = [];
	let total = 0;

	for await (const chunk of stream) {
		total += chunk.byteLength;
		if (total > maxBytes) {
			throw onTooLarge(maxBytes);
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

export interface PresignedTrackUploadResult {
	uploadUrl: string;
	expiresInSeconds: number;
	requiredHeaders: { "Content-Type": "audio/mpeg" };
}

export function assertValidTrackObjectKey(key: string): void {
	if (!TRACK_KEY_REGEX.test(key)) {
		throw new Error("Invalid track storage key.");
	}
}

export function resolveLocalTrackPath(
	key: string,
	baseDir: string = getLocalUploadBaseDir(),
): string {
	assertValidTrackObjectKey(key);
	const resolvedBaseDir = path.resolve(/*turbopackIgnore: true*/ baseDir);
	const resolvedPath = path.resolve(resolvedBaseDir, key);
	if (!resolvedPath.startsWith(resolvedBaseDir + path.sep)) {
		throw new Error("Storage path escapes base directory.");
	}
	return resolvedPath;
}

export function generateTrackObjectKey(userId: string): string {
	const key = `tracks/${userId}/${randomUUID()}.mp3`;
	assertValidTrackObjectKey(key);
	return key;
}

export function generateVerifiedTrackObjectKey(userId: string): string {
	const key = `tracks/${userId}/verified/${randomUUID()}.mp3`;
	assertValidTrackObjectKey(key);
	return key;
}

export async function createPresignedTrackUpload(params: {
	trackId: string;
	key: string;
	sizeBytes: number;
}): Promise<PresignedTrackUploadResult> {
	assertValidTrackObjectKey(params.key);

	if (process.env.NODE_ENV === "production" || isR2Configured()) {
		const config = getR2Config();
		const client = createR2Client(config);
		const command = new PutObjectCommand({
			Bucket: config.bucketName,
			Key: params.key,
			ContentType: "audio/mpeg",
			ContentLength: params.sizeBytes,
		});
		const uploadUrl = await getSignedUrl(client, command, {
			expiresIn: TRACK_PRESIGN_EXPIRES_IN_SECONDS,
		});

		return {
			uploadUrl,
			expiresInSeconds: TRACK_PRESIGN_EXPIRES_IN_SECONDS,
			requiredHeaders: { "Content-Type": "audio/mpeg" },
		};
	}

	return {
		uploadUrl: `/api/tracks/${params.trackId}/upload`,
		expiresInSeconds: TRACK_PRESIGN_EXPIRES_IN_SECONDS,
		requiredHeaders: { "Content-Type": "audio/mpeg" },
	};
}

export async function createPresignedTrackDownloadUrl(
	key: string,
): Promise<string> {
	assertValidTrackObjectKey(key);
	const config = getR2Config();
	const client = createR2Client(config);
	const command = new GetObjectCommand({
		Bucket: config.bucketName,
		Key: key,
		ResponseContentType: "audio/mpeg",
		ResponseContentDisposition: 'inline; filename="track.mp3"',
	});
	return getSignedUrl(client, command, {
		expiresIn: TRACK_STREAM_EXPIRES_IN_SECONDS,
	});
}

export async function writeLocalTrackBytes(
	key: string,
	bytes: Uint8Array,
	baseDir?: string,
): Promise<void> {
	if (!isLocalStorageEnabled()) {
		throw new Error(
			"Local track storage is disabled in production or when R2 is configured.",
		);
	}
	const targetPath = resolveLocalTrackPath(key, baseDir);
	await mkdir(path.dirname(targetPath), { recursive: true });
	const tmpPath = `${targetPath}.${randomUUID()}.tmp`;
	try {
		await writeFile(tmpPath, bytes);
		await rename(tmpPath, targetPath);
	} catch (error) {
		await unlink(tmpPath).catch(() => undefined);
		throw error;
	}
}

export async function inspectTrackObject(
	key: string,
	maxBytes: number = MAX_TRACK_SIZE_BYTES,
	baseDir?: string,
): Promise<{ sizeBytes: number; headerBytes: Uint8Array; etag?: string }> {
	assertValidTrackObjectKey(key);
	const headerMax = 4096;

	if (process.env.NODE_ENV === "production" || isR2Configured()) {
		const config = getR2Config();
		const client = createR2Client(config);
		try {
			const head = await client.send(
				new HeadObjectCommand({
					Bucket: config.bucketName,
					Key: key,
				}),
			);
			const sizeBytes = head.ContentLength ?? 0;
			if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
				throw new TrackObjectNotFoundError();
			}
			if (sizeBytes > maxBytes) {
				throw new TrackTooLargeError(maxBytes);
			}
			const etag = head.ETag;
			const rangeEnd = Math.min(sizeBytes - 1, headerMax - 1);
			const response = await client.send(
				new GetObjectCommand({
					Bucket: config.bucketName,
					Key: key,
					Range: `bytes=0-${rangeEnd}`,
					...(etag ? { IfMatch: etag } : {}),
				}),
			);
			if (!response.Body) {
				throw new TrackObjectNotFoundError();
			}
			const headerBytes = await readStreamBounded(
				response.Body as AsyncIterable<Uint8Array>,
				headerMax,
				() => new TrackRangeReadError(),
			);
			if (headerBytes.byteLength !== rangeEnd + 1) {
				throw new TrackRangeReadError();
			}
			return { sizeBytes, headerBytes, etag };
		} catch (error) {
			if (
				error instanceof TrackObjectNotFoundError ||
				error instanceof TrackTooLargeError ||
				error instanceof TrackPreconditionFailedError ||
				error instanceof TrackRangeReadError
			) {
				throw error;
			}
			const errName =
				error && typeof error === "object" && "name" in error
					? String((error as { name?: unknown }).name)
					: "";
			if (errName === "PreconditionFailed" || errName === "InvalidRange") {
				throw new TrackPreconditionFailedError();
			}
			if (errName === "NoSuchKey" || errName === "NotFound") {
				throw new TrackObjectNotFoundError();
			}
			throw error;
		}
	}

	const targetPath = resolveLocalTrackPath(key, baseDir);
	try {
		const info = await stat(/*turbopackIgnore: true*/ targetPath);
		if (info.size <= 0) {
			throw new TrackObjectNotFoundError();
		}
		if (info.size > maxBytes) {
			throw new TrackTooLargeError(maxBytes);
		}
		const handle = await open(/*turbopackIgnore: true*/ targetPath, "r");
		try {
			const length = Math.min(info.size, headerMax);
			const buffer = Buffer.alloc(length);
			const { bytesRead } = await handle.read(buffer, 0, length, 0);
			return {
				sizeBytes: info.size,
				headerBytes: new Uint8Array(buffer.subarray(0, bytesRead)),
				etag: `${info.size}:${info.mtimeMs}:${info.ino}`,
			};
		} finally {
			await handle.close();
		}
	} catch (error) {
		if (error instanceof TrackTooLargeError) {
			throw error;
		}
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			(error as { code?: unknown }).code === "ENOENT"
		) {
			throw new TrackObjectNotFoundError();
		}
		throw error;
	}
}

export async function getLocalTrackFileInfo(
	key: string,
	baseDir?: string,
): Promise<{ sizeBytes: number; filePath: string }> {
	const filePath = resolveLocalTrackPath(key, baseDir);
	try {
		const info = await stat(/*turbopackIgnore: true*/ filePath);
		return { sizeBytes: info.size, filePath };
	} catch (error) {
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			(error as { code?: unknown }).code === "ENOENT"
		) {
			throw new TrackObjectNotFoundError();
		}
		throw error;
	}
}

export async function readLocalTrackSlice(
	key: string,
	start: number,
	endInclusive: number,
	baseDir?: string,
): Promise<Uint8Array> {
	const filePath = resolveLocalTrackPath(key, baseDir);
	const length = Math.max(0, endInclusive - start + 1);
	const handle = await open(/*turbopackIgnore: true*/ filePath, "r");
	try {
		const buffer = Buffer.alloc(length);
		const { bytesRead } = await handle.read(buffer, 0, length, start);
		return new Uint8Array(buffer.subarray(0, bytesRead));
	} finally {
		await handle.close();
	}
}

export async function readTrackRangeBytes(
	key: string,
	start: number,
	length: number,
	baseDir?: string,
	ifMatchEtag?: string,
): Promise<Uint8Array> {
	assertValidTrackObjectKey(key);
	if (
		!Number.isSafeInteger(start) ||
		!Number.isSafeInteger(length) ||
		start < 0 ||
		length <= 0
	) {
		return new Uint8Array(0);
	}
	const cappedLength = Math.min(length, 4096);
	if (start > Number.MAX_SAFE_INTEGER - (cappedLength - 1)) {
		return new Uint8Array(0);
	}

	if (process.env.NODE_ENV === "production" || isR2Configured()) {
		const config = getR2Config();
		const client = createR2Client(config);
		const rangeEnd = start + (cappedLength - 1);
		try {
			const response = await client.send(
				new GetObjectCommand({
					Bucket: config.bucketName,
					Key: key,
					Range: `bytes=${start}-${rangeEnd}`,
					...(ifMatchEtag ? { IfMatch: ifMatchEtag } : {}),
				}),
			);
			if (!response.Body) {
				return new Uint8Array(0);
			}
			return await readStreamBounded(
				response.Body as AsyncIterable<Uint8Array>,
				cappedLength,
				() => new TrackRangeReadError(),
			);
		} catch (error) {
			if (error instanceof TrackRangeReadError) {
				throw error;
			}
			const errName =
				error && typeof error === "object" && "name" in error
					? String((error as { name?: unknown }).name)
					: "";
			if (errName === "PreconditionFailed" || errName === "InvalidRange") {
				throw new TrackPreconditionFailedError();
			}
			if (errName === "NoSuchKey" || errName === "NotFound") {
				throw new TrackObjectNotFoundError();
			}
			throw error;
		}
	}

	const targetPath = resolveLocalTrackPath(key, baseDir);
	try {
		const handle = await open(/*turbopackIgnore: true*/ targetPath, "r");
		try {
			if (ifMatchEtag) {
				const info = await handle.stat();
				const currentEtag = `${info.size}:${info.mtimeMs}:${info.ino}`;
				if (currentEtag !== ifMatchEtag) {
					throw new TrackPreconditionFailedError();
				}
			}
			const buffer = Buffer.alloc(cappedLength);
			const { bytesRead } = await handle.read(buffer, 0, cappedLength, start);
			return new Uint8Array(buffer.subarray(0, bytesRead));
		} finally {
			await handle.close();
		}
	} catch (error) {
		if (error instanceof TrackPreconditionFailedError) {
			throw error;
		}
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			(error as { code?: unknown }).code === "ENOENT"
		) {
			throw new TrackObjectNotFoundError();
		}
		throw error;
	}
}

/**
 * Copies a verified staging track object to its immutable verified key.
 * Caller is responsible for committing the DB transition BEFORE deleting sourceKey.
 */
export async function copyTrackToVerifiedObject(
	sourceKey: string,
	destKey: string,
	baseDir?: string,
	copySourceIfMatchEtag?: string,
): Promise<void> {
	assertValidTrackObjectKey(sourceKey);
	assertValidTrackObjectKey(destKey);
	if (sourceKey === destKey) {
		return;
	}

	if (process.env.NODE_ENV === "production" || isR2Configured()) {
		const config = getR2Config();
		const client = createR2Client(config);
		try {
			await client.send(
				new CopyObjectCommand({
					Bucket: config.bucketName,
					CopySource: `${config.bucketName}/${sourceKey}`,
					...(copySourceIfMatchEtag
						? { CopySourceIfMatch: copySourceIfMatchEtag }
						: {}),
					Key: destKey,
					ContentType: "audio/mpeg",
					MetadataDirective: "REPLACE",
				}),
			);
			return;
		} catch (error) {
			const errName =
				error && typeof error === "object" && "name" in error
					? String((error as { name?: unknown }).name)
					: "";
			if (errName === "PreconditionFailed" || errName === "InvalidRange") {
				throw new TrackPreconditionFailedError();
			}
			if (errName === "NoSuchKey" || errName === "NotFound") {
				throw new TrackObjectNotFoundError();
			}
			throw error;
		}
	}

	const sourcePath = resolveLocalTrackPath(sourceKey, baseDir);
	const destPath = resolveLocalTrackPath(destKey, baseDir);
	await mkdir(path.dirname(destPath), { recursive: true });
	const tmpPath = `${destPath}.${randomUUID()}.tmp`;
	try {
		const before = await stat(/*turbopackIgnore: true*/ sourcePath);
		const beforeEtag = `${before.size}:${before.mtimeMs}:${before.ino}`;
		if (copySourceIfMatchEtag && beforeEtag !== copySourceIfMatchEtag) {
			throw new TrackPreconditionFailedError();
		}
		await copyFile(/*turbopackIgnore: true*/ sourcePath, tmpPath);
		const after = await stat(/*turbopackIgnore: true*/ sourcePath);
		const afterEtag = `${after.size}:${after.mtimeMs}:${after.ino}`;
		if (afterEtag !== beforeEtag) {
			throw new TrackPreconditionFailedError();
		}
		await rename(tmpPath, destPath);
	} catch (error) {
		await unlink(tmpPath).catch(() => undefined);
		if (error instanceof TrackPreconditionFailedError) {
			throw error;
		}
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			(error as { code?: unknown }).code === "ENOENT"
		) {
			throw new TrackObjectNotFoundError();
		}
		throw error;
	}
}

export async function deleteSyllabusObjectBestEffort(
	key: string,
	baseDir?: string,
): Promise<void> {
	assertValidSyllabusObjectKey(key);
	try {
		if (process.env.NODE_ENV === "production" || isR2Configured()) {
			const config = getR2Config();
			const client = createR2Client(config);
			await client.send(
				new DeleteObjectCommand({
					Bucket: config.bucketName,
					Key: key,
				}),
			);
			return;
		}
		const targetPath = resolveLocalSyllabusPath(key, baseDir);
		await unlink(/*turbopackIgnore: true*/ targetPath);
	} catch (error) {
		const code =
			error && typeof error === "object" && "code" in error
				? String((error as { code?: unknown }).code)
				: "";
		if (code !== "ENOENT") {
			console.error("[storage] best-effort syllabus delete failed:", error);
		}
	}
}

export async function deleteTrackObjectBestEffort(
	key: string,
	baseDir?: string,
): Promise<void> {
	assertValidTrackObjectKey(key);
	try {
		if (process.env.NODE_ENV === "production" || isR2Configured()) {
			const config = getR2Config();
			const client = createR2Client(config);
			await client.send(
				new DeleteObjectCommand({
					Bucket: config.bucketName,
					Key: key,
				}),
			);
			return;
		}
		const targetPath = resolveLocalTrackPath(key, baseDir);
		await unlink(/*turbopackIgnore: true*/ targetPath);
	} catch (error) {
		const code =
			error && typeof error === "object" && "code" in error
				? String((error as { code?: unknown }).code)
				: "";
		if (code !== "ENOENT") {
			console.error("[storage] best-effort track delete failed:", error);
		}
	}
}
