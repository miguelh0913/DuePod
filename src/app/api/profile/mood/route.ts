import type { NextRequest } from "next/server";
import { updateUserMoodEmoji } from "@/lib/auth/repository";
import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import {
	internalErrorResponse,
	jsonNoStore,
	readJsonBounded,
	unauthorizedResponse,
	verifySameOrigin,
} from "@/lib/http/responses";
import { updateProfileMoodSchema } from "@/lib/mood/emojis";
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
		return internalErrorResponse("PATCH /api/profile/mood auth", error, {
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

	const parsed = updateProfileMoodSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid mood emoji.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const result = await updateUserMoodEmoji(user.id, parsed.data.moodEmoji);
		if (!result.found) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return jsonNoStore({ moodEmoji: result.moodEmoji }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("PATCH /api/profile/mood", error, {
			noStore: true,
		});
	}
}
