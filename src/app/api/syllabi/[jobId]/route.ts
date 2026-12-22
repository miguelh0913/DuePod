import type { NextRequest } from "next/server";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	internalErrorResponse,
	jsonNoStore,
	unauthorizedResponse,
} from "@/lib/http/responses";
import { getParseJobForUser } from "@/lib/syllabi/repository";
import { parseJobIdParamSchema } from "@/lib/syllabi/validation";

interface SyllabusJobRouteContext {
	params: Promise<{ jobId: string }>;
}

export async function GET(
	_request: NextRequest,
	context: SyllabusJobRouteContext,
) {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse("GET /api/syllabi/[jobId] auth", error, {
			noStore: true,
		});
	}

	const rawParams = await context.params;
	const parsedParams = parseJobIdParamSchema.safeParse(rawParams);
	if (!parsedParams.success) {
		return jsonNoStore(
			{
				error: "Invalid job id.",
				issues: parsedParams.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const job = await getParseJobForUser(user.id, parsedParams.data.jobId);
		if (!job) {
			return jsonNoStore({ error: "Parse job not found." }, { status: 404 });
		}
		return jsonNoStore({ job }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("GET /api/syllabi/[jobId]", error, {
			noStore: true,
		});
	}
}
