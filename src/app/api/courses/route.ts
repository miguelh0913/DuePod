import {
	getCurrentUser,
	type SessionUser,
	UnauthenticatedError,
} from "@/lib/auth/session";
import { listCoursesForUser } from "@/lib/deadlines/repository";
import {
	internalErrorResponse,
	jsonNoStore,
	unauthorizedResponse,
} from "@/lib/http/responses";

export async function GET() {
	let user: SessionUser;
	try {
		user = await getCurrentUser();
	} catch (error) {
		if (error instanceof UnauthenticatedError) {
			return unauthorizedResponse("Unauthorized.", { noStore: true });
		}
		return internalErrorResponse("GET /api/courses auth", error, {
			noStore: true,
		});
	}

	try {
		const courses = await listCoursesForUser(user.id);
		return jsonNoStore({ courses }, { status: 200 });
	} catch (error) {
		return internalErrorResponse("GET /api/courses", error, {
			noStore: true,
		});
	}
}
