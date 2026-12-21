import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
	CourseNotFoundError,
	createDeadline,
	listDeadlines,
} from "@/lib/deadlines/repository";
import {
	createDeadlineSchema,
	listDeadlinesQuerySchema,
} from "@/lib/deadlines/validation";

export async function GET(request: NextRequest) {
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

	const user = await getCurrentUser();
	const items = await listDeadlines(user.id, parsedQuery.data.status);

	return Response.json({ deadlines: items });
}

export async function POST(request: NextRequest) {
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

	const user = await getCurrentUser();

	try {
		const deadline = await createDeadline(user.id, parsed.data);
		return Response.json({ deadline }, { status: 201 });
	} catch (error) {
		if (error instanceof CourseNotFoundError) {
			return Response.json({ error: error.message }, { status: 404 });
		}
		throw error;
	}
}
