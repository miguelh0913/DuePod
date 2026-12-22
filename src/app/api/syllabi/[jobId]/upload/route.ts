import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	internalErrorResponse,
	jsonNoStore,
	unauthorizedResponse,
} from "@/lib/http/responses";
import {
	isLocalStorageEnabled,
	writeLocalSyllabusBytes,
} from "@/lib/storage/r2";
import { InvalidPdfError, verifyPdfBytes } from "@/lib/syllabi/pdf";
import {
	getParseJobRowForUser,
	markParseJobUploaded,
} from "@/lib/syllabi/repository";
import {
	MAX_SYLLABUS_SIZE_BYTES,
	parseJobIdParamSchema,
} from "@/lib/syllabi/validation";

interface SyllabusUploadRouteContext {
	params: Promise<{ jobId: string }>;
}

function isPdfContentType(headerValue: string | null): boolean {
	if (!headerValue) {
		return false;
	}
	const mediaType = headerValue.split(";", 1)[0]?.trim().toLowerCase();
	return mediaType === "application/pdf";
}

async function readRequestBytesBounded(
	request: NextRequest,
	maxBytes: number,
): Promise<Uint8Array> {
	if (!request.body) {
		return new Uint8Array(0);
	}

	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				throw new InvalidPdfError(
					`Uploaded PDF exceeds the ${maxBytes}-byte size limit.`,
				);
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}

	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
}

export async function PUT(
	request: NextRequest,
	context: SyllabusUploadRouteContext,
) {
	if (!isLocalStorageEnabled()) {
		return jsonNoStore({ error: "Not found." }, { status: 404 });
	}

	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse(
			"PUT /api/syllabi/[jobId]/upload auth",
			error,
			{ noStore: true },
		);
	}

	const rawParams = await context.params;
	const parsedParams = parseJobIdParamSchema.safeParse(rawParams);
	if (!parsedParams.success) {
		return jsonNoStore(
			{
				error: "Invalid job id.",
				issues: parsedParams.error.issues,
			},
			{ status: 400 },
		);
	}

	if (!isPdfContentType(request.headers.get("content-type"))) {
		return jsonNoStore(
			{ error: "Content-Type must be application/pdf." },
			{ status: 400 },
		);
	}

	const declaredLengthHeader = request.headers.get("content-length");
	if (declaredLengthHeader) {
		const declaredLength = Number(declaredLengthHeader);
		if (
			Number.isFinite(declaredLength) &&
			declaredLength > MAX_SYLLABUS_SIZE_BYTES
		) {
			return jsonNoStore(
				{
					error: `Uploaded PDF exceeds the ${MAX_SYLLABUS_SIZE_BYTES}-byte size limit.`,
				},
				{ status: 400 },
			);
		}
	}

	let job: Awaited<ReturnType<typeof getParseJobRowForUser>>;
	try {
		job = await getParseJobRowForUser(user.id, parsedParams.data.jobId);
	} catch (error) {
		return internalErrorResponse("PUT /api/syllabi/[jobId]/upload", error, {
			noStore: true,
		});
	}

	if (!job) {
		return jsonNoStore({ error: "Parse job not found." }, { status: 404 });
	}

	if (job.status !== "pending_upload") {
		return jsonNoStore(
			{ error: "Parse job is no longer accepting uploads." },
			{ status: 409 },
		);
	}

	let bytes: Uint8Array;
	try {
		bytes = await readRequestBytesBounded(request, MAX_SYLLABUS_SIZE_BYTES);
		verifyPdfBytes(bytes, MAX_SYLLABUS_SIZE_BYTES);
	} catch (error) {
		if (error instanceof InvalidPdfError) {
			return jsonNoStore({ error: error.message }, { status: 400 });
		}
		return internalErrorResponse("PUT /api/syllabi/[jobId]/upload", error, {
			noStore: true,
		});
	}

	try {
		await writeLocalSyllabusBytes(job.r2ObjectKey, bytes);
		const updated = await markParseJobUploaded(
			user.id,
			job.id,
			bytes.byteLength,
		);
		if (!updated) {
			return jsonNoStore(
				{ error: "Parse job is no longer accepting uploads." },
				{ status: 409 },
			);
		}

		return jsonNoStore(
			{ jobId: updated.id, status: updated.status },
			{ status: 200 },
		);
	} catch (error) {
		return internalErrorResponse("PUT /api/syllabi/[jobId]/upload", error, {
			noStore: true,
		});
	}
}
