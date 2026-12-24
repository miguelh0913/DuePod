import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import { serializeDeadlinesToIcs } from "@/lib/calendar/ics";
import {
	getCourseForUser,
	listDeadlinesForExport,
} from "@/lib/deadlines/repository";
import { exportCalendarQuerySchema } from "@/lib/deadlines/validation";
import {
	internalErrorResponse,
	jsonNoStore,
	unauthorizedResponse,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";

const CALENDAR_FILENAME = "duepod-deadlines.ics";

export async function GET(request: NextRequest) {
	// 1. Auth-first ordering: reject unauthenticated callers before rate-limiting, validation, or DB access.
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse("GET /api/calendar/export.ics auth", error, {
			noStore: true,
		});
	}

	// 2. Per-user sliding-window rate limit.
	const rateLimitResponse = await enforceRateLimit("calendarExport", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	// 3. Validate query parameters (omitted -> undefined; explicit empty string -> "" -> 400).
	const searchParams = request.nextUrl.searchParams;
	const rawStatus = searchParams.has("status")
		? (searchParams.get("status") ?? "")
		: undefined;
	const rawCourseId = searchParams.has("courseId")
		? (searchParams.get("courseId") ?? "")
		: undefined;

	const parsedQuery = exportCalendarQuerySchema.safeParse({
		status: rawStatus,
		courseId: rawCourseId,
	});
	if (!parsedQuery.success) {
		return jsonNoStore(
			{
				error: "Invalid query parameters.",
				issues: parsedQuery.error.issues,
			},
			{ status: 400 },
		);
	}

	const { status, courseId } = parsedQuery.data;

	try {
		if (courseId) {
			const course = await getCourseForUser(user.id, courseId);
			if (!course) {
				return jsonNoStore({ error: "Course not found." }, { status: 404 });
			}
		}

		const items = await listDeadlinesForExport(user.id, { status, courseId });
		const icsBody = serializeDeadlinesToIcs(items);

		return new Response(icsBody, {
			status: 200,
			headers: {
				"Content-Type": "text/calendar; charset=utf-8",
				"Content-Disposition": `attachment; filename="${CALENDAR_FILENAME}"`,
				"Cache-Control": "no-store",
				"X-Content-Type-Options": "nosniff",
			},
		});
	} catch (error) {
		return internalErrorResponse("GET /api/calendar/export.ics", error, {
			noStore: true,
		});
	}
}
