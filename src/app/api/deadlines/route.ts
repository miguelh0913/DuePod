import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	CourseNotFoundError,
	createDeadline,
	listDeadlines,
} from "@/lib/deadlines/repository";
import {
	createDeadlineSchema,
	listDeadlinesQuerySchema,
} from "@/lib/deadlines/validation";
import {
	internalErrorResponse,
	jsonNoStore,
	readJsonBounded,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { computeMood } from "@/lib/mood/engine";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse("GET /api/deadlines auth", error, {
			noStore: true,
		});
	}

	const rawStatus = request.nextUrl.searchParams.get("status") ?? undefined;
	const parsedQuery = listDeadlinesQuerySchema.safeParse({ status: rawStatus });

	if (!parsedQuery.success) {
		return jsonNoStore(
			{
				error: "Invalid query parameters.",
				issues: parsedQuery.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const items = await listDeadlines(user.id, parsedQuery.data.status);
		const upcomingForMood =
			parsedQuery.data.status === "survived"
				? await listDeadlines(user.id, "upcoming")
				: items;
		const { mood, stressPct } = computeMood(upcomingForMood);

		return jsonNoStore({ deadlines: items, mood, stressPct });
	} catch (error) {
		return internalErrorResponse("GET /api/deadlines", error, {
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
		return internalErrorResponse("POST /api/deadlines auth", error, {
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

	const parsed = createDeadlineSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid deadline payload.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const deadline = await createDeadline(user.id, parsed.data);
		return jsonNoStore({ deadline }, { status: 201 });
	} catch (error) {
		if (error instanceof CourseNotFoundError) {
			return jsonNoStore({ error: error.message }, { status: 404 });
		}
		return internalErrorResponse("POST /api/deadlines", error, {
			noStore: true,
		});
	}
}
