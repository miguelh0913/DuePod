import type { NextRequest } from "next/server";
import {
	ExtractionTimeoutError,
	ExtractionUpstreamError,
	ExtractionValidationError,
	extractDeadlinesFromSyllabusText,
} from "@/lib/ai/syllabus-extractor";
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
import { enforceRateLimit } from "@/lib/rate-limit";
import {
	readSyllabusBytesBounded,
	SyllabusObjectNotFoundError,
	SyllabusTooLargeError,
} from "@/lib/storage/r2";
import {
	extractPdfText,
	hasSufficientPdfText,
	InvalidPdfError,
	verifyPdfBytes,
} from "@/lib/syllabi/pdf";
import {
	claimParseJobForParsing,
	completeParseJob,
	failParseJob,
	getParseJobRowForUser,
} from "@/lib/syllabi/repository";
import {
	MAX_SYLLABUS_SIZE_BYTES,
	parseJobIdParamSchema,
} from "@/lib/syllabi/validation";

interface SyllabusParseRouteContext {
	params: Promise<{ jobId: string }>;
}

const INSUFFICIENT_TEXT_MESSAGE =
	"PDF does not contain enough selectable text. Scanned image-only PDFs are not supported yet.";
const GENERIC_PARSE_FAILURE_MESSAGE =
	"Syllabus parsing failed. Please try again.";

export const maxDuration = 60;

function getSanitizedParseErrorMessage(error: unknown): string {
	if (
		error instanceof SyllabusObjectNotFoundError ||
		error instanceof SyllabusTooLargeError ||
		error instanceof InvalidPdfError ||
		error instanceof ExtractionValidationError ||
		error instanceof ExtractionTimeoutError ||
		error instanceof ExtractionUpstreamError
	) {
		return error.message;
	}
	return GENERIC_PARSE_FAILURE_MESSAGE;
}

export async function POST(
	_request: NextRequest,
	context: SyllabusParseRouteContext,
) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse(
			"POST /api/syllabi/[jobId]/parse auth",
			error,
			{
				noStore: true,
			},
		);
	}

	const rateLimitResponse = await enforceRateLimit("syllabusBurst", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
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

	const { jobId } = parsedParams.data;

	let claimed: Awaited<ReturnType<typeof claimParseJobForParsing>>;
	try {
		const existing = await getParseJobRowForUser(user.id, jobId);
		if (!existing) {
			return jsonNoStore({ error: "Parse job not found." }, { status: 404 });
		}

		claimed = await claimParseJobForParsing(user.id, jobId);
		if (!claimed) {
			return jsonNoStore(
				{ error: "Parse job cannot be triggered in its current state." },
				{ status: 409 },
			);
		}
	} catch (error) {
		return internalErrorResponse("POST /api/syllabi/[jobId]/parse", error, {
			noStore: true,
		});
	}

	try {
		const bytes = await readSyllabusBytesBounded(
			claimed.r2ObjectKey,
			MAX_SYLLABUS_SIZE_BYTES,
		);
		verifyPdfBytes(bytes, MAX_SYLLABUS_SIZE_BYTES);

		const text = await extractPdfText(bytes);
		if (!hasSufficientPdfText(text)) {
			const failed = await failParseJob(
				user.id,
				claimed.id,
				INSUFFICIENT_TEXT_MESSAGE,
			);
			if (!failed) {
				return jsonNoStore({ error: "Parse job not found." }, { status: 404 });
			}
			return jsonNoStore({ job: failed }, { status: 200 });
		}

		const extractedItems = await extractDeadlinesFromSyllabusText(text);
		const completed = await completeParseJob(
			user.id,
			claimed.id,
			extractedItems,
		);
		if (!completed) {
			return jsonNoStore({ error: "Parse job not found." }, { status: 404 });
		}

		return jsonNoStore({ job: completed }, { status: 200 });
	} catch (error) {
		const sanitizedMessage = getSanitizedParseErrorMessage(error);
		if (sanitizedMessage === GENERIC_PARSE_FAILURE_MESSAGE) {
			console.error("[POST /api/syllabi/[jobId]/parse] Parse failure:", error);
		}

		try {
			const failed = await failParseJob(user.id, claimed.id, sanitizedMessage);
			if (!failed) {
				return jsonNoStore({ error: "Parse job not found." }, { status: 404 });
			}
			return jsonNoStore({ job: failed }, { status: 200 });
		} catch (failError) {
			return internalErrorResponse(
				"POST /api/syllabi/[jobId]/parse fail",
				failError,
				{ noStore: true },
			);
		}
	}
}
