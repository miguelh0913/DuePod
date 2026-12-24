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
	unauthorizedResponse,
} from "@/lib/http/responses";
import { enforceRateLimit } from "@/lib/rate-limit";
import { updateThemeSchema } from "@/lib/theme/presets";

export async function PATCH(request: NextRequest) {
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

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return jsonNoStore({ error: "Invalid JSON body." }, { status: 400 });
	}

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
