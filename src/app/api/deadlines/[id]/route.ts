import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
	deleteDeadline,
	updateDeadlineStatus,
} from "@/lib/deadlines/repository";
import {
	deadlineIdParamSchema,
	updateDeadlineSchema,
} from "@/lib/deadlines/validation";

interface DeadlineRouteContext {
	params: Promise<{ id: string }>;
}

export async function PATCH(
	request: NextRequest,
	context: DeadlineRouteContext,
) {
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

	const user = await getCurrentUser();
	const deadline = await updateDeadlineStatus(
		user.id,
		parsedParams.data.id,
		parsedBody.data.status,
	);

	if (!deadline) {
		return Response.json({ error: "Deadline not found." }, { status: 404 });
	}

	return Response.json({ deadline });
}

export async function DELETE(
	_request: NextRequest,
	context: DeadlineRouteContext,
) {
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

	const user = await getCurrentUser();
	const deleted = await deleteDeadline(user.id, parsedParams.data.id);

	if (!deleted) {
		return Response.json({ error: "Deadline not found." }, { status: 404 });
	}

	return new Response(null, { status: 204 });
}
