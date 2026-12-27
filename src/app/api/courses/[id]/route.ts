import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	CourseDeleteConflictError,
	deleteCourse,
	updateCourse,
} from "@/lib/deadlines/repository";
import {
	courseIdParamSchema,
	updateCourseSchema,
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

interface CourseRouteContext {
	params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: CourseRouteContext) {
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
		return internalErrorResponse("PATCH /api/courses/[id] auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("userWrite", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	const rawParams = await context.params;
	const parsedParams = courseIdParamSchema.safeParse(rawParams);
	if (!parsedParams.success) {
		return jsonNoStore(
			{
				error: "Invalid course id.",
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

	const parsedBody = updateCourseSchema.safeParse(body);
	if (!parsedBody.success) {
		return jsonNoStore(
			{
				error: "Invalid course update payload.",
				issues: parsedBody.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const course = await updateCourse(
			user.id,
			parsedParams.data.id,
			parsedBody.data,
		);
		if (!course) {
			return jsonNoStore({ error: "Course not found." }, { status: 404 });
		}
		return jsonNoStore({ course }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("PATCH /api/courses/[id]", error, {
			noStore: true,
		});
	}
}

export async function DELETE(
	request: NextRequest,
	context: CourseRouteContext,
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
		return internalErrorResponse("DELETE /api/courses/[id] auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("userWrite", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	const rawParams = await context.params;
	const parsedParams = courseIdParamSchema.safeParse(rawParams);
	if (!parsedParams.success) {
		return jsonNoStore(
			{
				error: "Invalid course id.",
				issues: parsedParams.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const deleted = await deleteCourse(user.id, parsedParams.data.id);
		if (!deleted) {
			return jsonNoStore({ error: "Course not found." }, { status: 404 });
		}
		return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
	} catch (error) {
		if (error instanceof CourseDeleteConflictError) {
			return jsonNoStore(
				{ error: error.message, reason: error.reason },
				{ status: 409 },
			);
		}
		return internalErrorResponse("DELETE /api/courses/[id]", error, {
			noStore: true,
		});
	}
}
