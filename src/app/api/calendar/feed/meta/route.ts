import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import { getCalendarFeedMeta } from "@/lib/calendar/repository";
import {
	internalErrorResponse,
	jsonNoStore,
	unauthorizedResponse,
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
		return internalErrorResponse("GET /api/calendar/feed/meta auth", error, {
			noStore: true,
		});
	}

	const rateLimitResponse = await enforceRateLimit("calendarExport", user.id);
	if (rateLimitResponse) {
		return rateLimitResponse;
	}

	try {
		const meta = await getCalendarFeedMeta(user.id);
		return jsonNoStore(meta);
	} catch (error) {
		return internalErrorResponse("GET /api/calendar/feed/meta", error, {
			noStore: true,
		});
	}
}
