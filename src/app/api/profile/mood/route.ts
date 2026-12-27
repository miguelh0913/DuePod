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
	unauthorizedResponse,
} from "@/lib/http/responses";
import { updateProfileMoodSchema } from "@/lib/mood/emojis";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function PATCH(request: NextRequest) {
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

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return jsonNoStore({ error: "Invalid JSON body." }, { status: 400 });
	}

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
