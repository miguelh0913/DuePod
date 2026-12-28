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

export const DEFAULT_MAX_JSON_BYTES = 16 * 1024;
export const BATCH_MAX_JSON_BYTES = 64 * 1024;

export type BoundedJsonResult =
	{ ok: true; data: unknown } | { ok: false; response: NextResponse };

/**
 * Rejects cross-site browser requests (including sibling subdomains) when Origin or
 * Sec-Fetch-Site headers are present. Requests without those headers (e.g., CLI/mobile)
 * continue to be protected by HttpOnly/SameSite=Lax cookies and server-side auth.
 */
export function verifySameOrigin(request: Request): NextResponse | null {
	const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
	if (fetchSite === "cross-site") {
		return jsonNoStore(
			{ error: "Cross-site request blocked." },
			{ status: 403 },
		);
	}

	const origin = request.headers.get("origin");
	if (!origin) {
		return null;
	}

	let originHost: string;
	try {
		originHost = new URL(origin).host.toLowerCase();
	} catch {
		return jsonNoStore({ error: "Invalid Origin header." }, { status: 403 });
	}

	// Production deployments must run behind a proxy that overwrites x-forwarded-host/host (e.g. Vercel).
	const forwardedHost = request.headers
		.get("x-forwarded-host")
		?.split(",", 1)[0]
		?.trim();
	const rawHost = request.headers.get("host")?.split(",", 1)[0]?.trim();
	let fallbackHost = "";
	try {
		fallbackHost = new URL(request.url).host;
	} catch {
		fallbackHost = "";
	}
	const expectedHost = (forwardedHost || rawHost || fallbackHost).toLowerCase();

	if (!expectedHost || originHost !== expectedHost) {
		return jsonNoStore(
			{ error: "Cross-origin request blocked." },
			{ status: 403 },
		);
	}

	return null;
}

/**
 * Reads and parses a JSON request body with a strict byte ceiling before parsing.
 */
export async function readJsonBounded(
	request: Request,
	maxBytes: number = DEFAULT_MAX_JSON_BYTES,
): Promise<BoundedJsonResult> {
	const contentLengthRaw = request.headers.get("content-length");
	if (contentLengthRaw) {
		const contentLength = Number.parseInt(contentLengthRaw, 10);
		if (Number.isFinite(contentLength) && contentLength > maxBytes) {
			return {
				ok: false,
				response: jsonNoStore(
					{ error: "Request body is too large." },
					{ status: 413 },
				),
			};
		}
	}

	if (!request.body) {
		return {
			ok: false,
			response: jsonNoStore({ error: "Invalid JSON body." }, { status: 400 }),
		};
	}

	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let totalBytes = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			totalBytes += value.byteLength;
			if (totalBytes > maxBytes) {
				await reader.cancel().catch(() => undefined);
				return {
					ok: false,
					response: jsonNoStore(
						{ error: "Request body is too large." },
						{ status: 413 },
					),
				};
			}
			chunks.push(value);
		}
	} catch {
		return {
			ok: false,
			response: jsonNoStore({ error: "Invalid JSON body." }, { status: 400 }),
		};
	} finally {
		reader.releaseLock();
	}

	const merged = new Uint8Array(totalBytes);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}

	try {
		const text = new TextDecoder("utf-8", { fatal: true }).decode(merged);
		return { ok: true, data: JSON.parse(text) as unknown };
	} catch {
		return {
			ok: false,
			response: jsonNoStore({ error: "Invalid JSON body." }, { status: 400 }),
		};
	}
}
