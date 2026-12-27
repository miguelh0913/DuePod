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
import { listReadyTracksForUser } from "@/lib/tracks/repository";

export async function GET() {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse("GET /api/tracks auth", error, {
			noStore: true,
		});
	}

	try {
		const tracks = await listReadyTracksForUser(user.id);
		return jsonNoStore({ tracks }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("GET /api/tracks", error, {
			noStore: true,
		});
	}
}
