import { getSessionUser } from "@/lib/auth/session";
import {
	internalErrorResponse,
	jsonNoStore,
	unauthorizedResponse,
} from "@/lib/http/responses";

export async function GET() {
	try {
		const user = await getSessionUser();
		if (!user) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return jsonNoStore({ user }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("GET /api/auth/me", error, {
			noStore: true,
		});
	}
}
