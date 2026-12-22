import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	deleteDeadline,
	updateDeadlineStatus,
} from "@/lib/deadlines/repository";
import {
	deadlineIdParamSchema,
	updateDeadlineSchema,
} from "@/lib/deadlines/validation";
import {
	internalErrorResponse,
	unauthorizedResponse,
} from "@/lib/http/responses";

interface DeadlineRouteContext {
	params: Promise<{ id: string }>;
}

export async function PATCH(
	request: NextRequest,
	context: DeadlineRouteContext,
) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse();
		}
		return internalErrorResponse("PATCH /api/deadlines/[id] auth", error);
	}

	const rawParams = await context.params;
	const parsedParams = deadlineIdParamSchema.safeParse(rawParams);
	if (!parsedParams.success) {
		return Response.json(
			{
				error: "Invalid deadline id.",
				issues: parsedParams.error.issues,
			},
			{ status: 400 },
		);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON body." }, { status: 400 });
	}

	const parsedBody = updateDeadlineSchema.safeParse(body);
	if (!parsedBody.success) {
		return Response.json(
			{
				error: "Invalid deadline update payload.",
				issues: parsedBody.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const deadline = await updateDeadlineStatus(
			user.id,
			parsedParams.data.id,
			parsedBody.data.status,
		);

		if (!deadline) {
			return Response.json({ error: "Deadline not found." }, { status: 404 });
		}

		return Response.json({ deadline });
	} catch (error) {
		return internalErrorResponse("PATCH /api/deadlines/[id]", error);
	}
}

export async function DELETE(
	_request: NextRequest,
	context: DeadlineRouteContext,
) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse();
		}
		return internalErrorResponse("DELETE /api/deadlines/[id] auth", error);
	}

	const rawParams = await context.params;
	const parsedParams = deadlineIdParamSchema.safeParse(rawParams);
	if (!parsedParams.success) {
		return Response.json(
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
			return Response.json({ error: "Deadline not found." }, { status: 404 });
		}

		return new Response(null, { status: 204 });
	} catch (error) {
		return internalErrorResponse("DELETE /api/deadlines/[id]", error);
	}
}
