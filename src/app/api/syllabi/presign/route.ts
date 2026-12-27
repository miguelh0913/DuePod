import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	internalErrorResponse,
	jsonNoStore,
	rateLimitExceededResponse,
	readJsonBounded,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
	createPresignedSyllabusUpload,
	generateSyllabusObjectKey,
	getR2Config,
	isR2Configured,
} from "@/lib/storage/r2";
import {
	createParseJobWithQuota,
	failParseJob,
	RateLimitExceededError,
} from "@/lib/syllabi/repository";
import {
	MAX_PARSE_JOBS_PER_HOUR,
	presignUploadSchema,
	sanitizeDisplayFilename,
} from "@/lib/syllabi/validation";

export async function POST(request: NextRequest) {
	const originError = verifySameOrigin(request);
	if (originError) {
		return originError;
	}

	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse("POST /api/syllabi/presign auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("syllabusBurst", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	const jsonResult = await readJsonBounded(request);
	if (!jsonResult.ok) {
		return jsonResult.response;
	}
	const body = jsonResult.data;

	const parsed = presignUploadSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid upload metadata.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	let createdJobId: string | null = null;
	try {
		if (process.env.NODE_ENV === "production" || isR2Configured()) {
			getR2Config();
		}

		const originalFilename = sanitizeDisplayFilename(parsed.data.filename);
		const r2ObjectKey = generateSyllabusObjectKey(user.id);
		const job = await createParseJobWithQuota(user.id, {
			r2ObjectKey,
			originalFilename,
			fileSizeBytes: parsed.data.sizeBytes,
		});
		createdJobId = job.id;

		const presign = await createPresignedSyllabusUpload({
			jobId: job.id,
			key: r2ObjectKey,
			sizeBytes: job.fileSizeBytes,
		});

		return jsonNoStore(
			{
				jobId: job.id,
				uploadUrl: presign.uploadUrl,
				requiredHeaders: presign.requiredHeaders,
				expiresInSeconds: presign.expiresInSeconds,
				status: job.status,
			},
			{ status: 201 },
		);
	} catch (error) {
		if (error instanceof RateLimitExceededError) {
			return rateLimitExceededResponse({
				limit: MAX_PARSE_JOBS_PER_HOUR,
				remaining: 0,
				resetAtSeconds: Math.ceil(Date.now() / 1000) + error.retryAfterSeconds,
				retryAfterSeconds: error.retryAfterSeconds,
				message: error.message,
			});
		}
		if (createdJobId) {
			try {
				await failParseJob(
					user.id,
					createdJobId,
					"Failed to initialize upload target.",
				);
			} catch (cleanupError) {
				console.error(
					"[POST /api/syllabi/presign cleanup] Failed to mark job failed:",
					cleanupError,
				);
			}
		}
		return internalErrorResponse("POST /api/syllabi/presign", error, {
			noStore: true,
		});
	}
}
