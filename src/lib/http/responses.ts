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

export interface RateLimitResponseMeta {
	limit: number;
	remaining: number;
	resetAtSeconds: number;
	retryAfterSeconds: number;
	message?: string;
}

export function rateLimitExceededResponse(
	meta: RateLimitResponseMeta,
): NextResponse {
	const retryAfter = Math.max(1, Math.ceil(meta.retryAfterSeconds));
	const remaining = Math.max(0, Math.floor(meta.remaining));
	const limit = Math.max(1, Math.floor(meta.limit));
	const reset = Math.max(0, Math.ceil(meta.resetAtSeconds));

	return jsonNoStore(
		{ error: meta.message ?? "Too many requests. Please try again later." },
		{
			status: 429,
			headers: {
				"Retry-After": String(retryAfter),
				"X-RateLimit-Limit": String(limit),
				"X-RateLimit-Remaining": String(remaining),
				"X-RateLimit-Reset": String(reset),
			},
		},
	);
}

export function serviceUnavailableResponse(
	message = "Service temporarily unavailable. Please try again.",
): NextResponse {
	return jsonNoStore({ error: message }, { status: 503 });
}
