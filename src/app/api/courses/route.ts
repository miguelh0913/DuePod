import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import { createCourse, listCoursesForUser } from "@/lib/deadlines/repository";
import { createCourseSchema } from "@/lib/deadlines/validation";
import {
	internalErrorResponse,
	jsonNoStore,
	readJsonBounded,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET() {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse("GET /api/courses auth", error, {
			noStore: true,
		});
	}

	try {
		const courses = await listCoursesForUser(user.id);
		return jsonNoStore({ courses }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("GET /api/courses", error, {
			noStore: true,
		});
	}
}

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
		return internalErrorResponse("POST /api/courses auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("userWrite", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	const jsonResult = await readJsonBounded(request);
	if (!jsonResult.ok) {
		return jsonResult.response;
	}
	const body = jsonResult.data;

	const parsed = createCourseSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid course payload.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const course = await createCourse(user.id, parsed.data);
		return jsonNoStore({ course }, { status: 201 });
	} catch (error) {
		return internalErrorResponse("POST /api/courses", error, {
			noStore: true,
		});
	}
}
