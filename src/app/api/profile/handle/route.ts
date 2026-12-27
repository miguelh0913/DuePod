import type { NextRequest } from "next/server";
import { UsernameTakenError, updateUserUsername } from "@/lib/auth/repository";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import { updateProfileHandleSchema } from "@/lib/auth/validation";
import {
	internalErrorResponse,
	jsonNoStore,
	readJsonBounded,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function PATCH(request: NextRequest) {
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
		return internalErrorResponse("PATCH /api/profile/handle auth", error, {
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

	const parsed = updateProfileHandleSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid handle.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const username = await updateUserUsername(user.id, parsed.data.username);
		if (!username) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return jsonNoStore({ username }, { status: 200 });
	} catch (error) {
		if (error instanceof UsernameTakenError) {
			return jsonNoStore({ error: error.message }, { status: 409 });
		}
		return internalErrorResponse("PATCH /api/profile/handle", error, {
			noStore: true,
		});
	}
}
