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
	unauthorizedResponse,
} from "@/lib/http/responses";
import { computeMood } from "@/lib/mood/engine";

export async function GET(request: NextRequest) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse();
		}
		return internalErrorResponse("GET /api/deadlines auth", error);
	}

	const rawStatus = request.nextUrl.searchParams.get("status") ?? undefined;
	const parsedQuery = listDeadlinesQuerySchema.safeParse({ status: rawStatus });

	if (!parsedQuery.success) {
		return Response.json(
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

		return Response.json({ deadlines: items, mood, stressPct });
	} catch (error) {
		return internalErrorResponse("GET /api/deadlines", error);
	}
}

export async function POST(request: NextRequest) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse();
		}
		return internalErrorResponse("POST /api/deadlines auth", error);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON body." }, { status: 400 });
	}

	const parsed = createDeadlineSchema.safeParse(body);
	if (!parsed.success) {
		return Response.json(
			{
				error: "Invalid deadline payload.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const deadline = await createDeadline(user.id, parsed.data);
		return Response.json({ deadline }, { status: 201 });
	} catch (error) {
		if (error instanceof CourseNotFoundError) {
			return Response.json({ error: error.message }, { status: 404 });
		}
		return internalErrorResponse("POST /api/deadlines", error);
	}
}
