import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";

export const NO_STORE_HEADERS = {
	"Cache-Control": "no-store",
} as const;

export function jsonNoStore(
	body: unknown,
	init: ResponseInit = {},
): NextResponse {
	const headers = new Headers(init.headers);
	headers.set("Cache-Control", "no-store");
	return NextResponse.json(body, {
		...init,
		headers,
	});
}

export function unauthorizedResponse(
	message = "Unauthorized.",
	options: { noStore?: boolean } = {},
): NextResponse {
	if (options.noStore) {
		return jsonNoStore({ error: message }, { status: 401 });
	}
	return NextResponse.json({ error: message }, { status: 401 });
}

export function internalErrorResponse(
	context: string,
	error: unknown,
	options: { noStore?: boolean } = {},
): NextResponse {
	// Let Next.js prerender/navigation control-flow errors (e.g., cookies() during build) propagate.
	unstable_rethrow(error);
	console.error(`[${context}] Unexpected error:`, error);
	if (options.noStore) {
		return jsonNoStore({ error: "Internal server error." }, { status: 500 });
	}
	return NextResponse.json(
		{ error: "Internal server error." },
		{ status: 500 },
	);
}
