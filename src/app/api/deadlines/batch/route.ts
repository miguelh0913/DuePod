import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	CourseNotFoundError,
	createDeadlinesBatch,
} from "@/lib/deadlines/repository";
import { batchCreateDeadlinesSchema } from "@/lib/deadlines/validation";
import {
	BATCH_MAX_JSON_BYTES,
	internalErrorResponse,
	jsonNoStore,
	readJsonBounded,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";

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
		return internalErrorResponse("POST /api/deadlines/batch auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("userWrite", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	const jsonResult = await readJsonBounded(request, BATCH_MAX_JSON_BYTES);
	if (!jsonResult.ok) {
		return jsonResult.response;
	}
	const body = jsonResult.data;

	const parsed = batchCreateDeadlinesSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid batch deadline payload.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const deadlines = await createDeadlinesBatch(user.id, parsed.data.items);
		return jsonNoStore(
			{
				createdCount: deadlines.length,
				deadlines,
			},
			{ status: 201 },
		);
	} catch (error) {
		if (error instanceof CourseNotFoundError) {
			return jsonNoStore({ error: error.message }, { status: 404 });
		}
		return internalErrorResponse("POST /api/deadlines/batch", error, {
			noStore: true,
		});
	}
}
