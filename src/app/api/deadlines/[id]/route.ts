import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	CourseNotFoundError,
	deleteDeadline,
	updateDeadline,
} from "@/lib/deadlines/repository";
import {
	deadlineIdParamSchema,
	updateDeadlineSchema,
} from "@/lib/deadlines/validation";
import {
	internalErrorResponse,
	jsonNoStore,
	NO_STORE_HEADERS,
	readJsonBounded,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";

interface DeadlineRouteContext {
	params: Promise<{ id: string }>;
}

export async function PATCH(
	request: NextRequest,
	context: DeadlineRouteContext,
) {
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
		return internalErrorResponse("PATCH /api/deadlines/[id] auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("userWrite", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	const rawParams = await context.params;
	const parsedParams = deadlineIdParamSchema.safeParse(rawParams);
	if (!parsedParams.success) {
		return jsonNoStore(
			{
				error: "Invalid deadline id.",
				issues: parsedParams.error.issues,
			},
			{ status: 400 },
		);
	}

	const jsonResult = await readJsonBounded(request);
	if (!jsonResult.ok) {
		return jsonResult.response;
	}
	const body = jsonResult.data;

	const parsedBody = updateDeadlineSchema.safeParse(body);
	if (!parsedBody.success) {
		return jsonNoStore(
			{
				error: "Invalid deadline update payload.",
				issues: parsedBody.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const deadline = await updateDeadline(
			user.id,
			parsedParams.data.id,
			parsedBody.data,
		);

		if (!deadline) {
			return jsonNoStore({ error: "Deadline not found." }, { status: 404 });
		}

		return jsonNoStore({ deadline });
	} catch (error) {
		if (error instanceof CourseNotFoundError) {
			return jsonNoStore({ error: "Course not found." }, { status: 404 });
		}
		return internalErrorResponse("PATCH /api/deadlines/[id]", error, {
			noStore: true,
		});
	}
}

export async function DELETE(
	request: NextRequest,
	context: DeadlineRouteContext,
) {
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
		return internalErrorResponse("DELETE /api/deadlines/[id] auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("userWrite", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	const rawParams = await context.params;
	const parsedParams = deadlineIdParamSchema.safeParse(rawParams);
	if (!parsedParams.success) {
		return jsonNoStore(
			{
				error: "Invalid deadline id.",
				issues: parsedParams.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const deleted = await deleteDeadline(user.id, parsedParams.data.id);

		if (!deleted) {
			return jsonNoStore({ error: "Deadline not found." }, { status: 404 });
		}

		return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
	} catch (error) {
		return internalErrorResponse("DELETE /api/deadlines/[id]", error, {
			noStore: true,
		});
	}
}
