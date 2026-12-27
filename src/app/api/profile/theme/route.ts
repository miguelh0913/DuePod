import type { NextRequest } from "next/server";
import { updateUserThemeConfig } from "@/lib/auth/repository";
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
import { enforceRateLimit } from "@/lib/rate-limit";
import { updateThemeSchema } from "@/lib/theme/presets";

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
		return internalErrorResponse("PATCH /api/profile/theme auth", error, {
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

	const parsed = updateThemeSchema.safeParse(body);
	if (!parsed.success) {
		return jsonNoStore(
			{
				error: "Invalid theme configuration.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const themeConfig = await updateUserThemeConfig(user.id, parsed.data);
		if (!themeConfig) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return jsonNoStore({ themeConfig }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("PATCH /api/profile/theme", error, {
			noStore: true,
		});
	}
}
