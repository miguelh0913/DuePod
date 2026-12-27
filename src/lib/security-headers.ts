export interface SecurityHeader {
	key: string;
	value: string;
}

export interface SecurityHeadersOptions {
	isProd: boolean;
	isDev: boolean;
	r2Endpoint?: string;
}

const DEFAULT_R2_CONNECT_ORIGIN = "https://*.r2.cloudflarestorage.com";

export function deriveR2Origin(rawEndpoint?: string): string | null {
	const trimmed = rawEndpoint?.trim();
	if (!trimmed) {
		return null;
	}

	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol !== "https:") {
			return null;
		}
		return parsed.origin;
	} catch {
		return null;
	}
}

export function buildCspHeader(options: SecurityHeadersOptions): string {
	const scriptSrc = [
		"'self'",
		"'unsafe-inline'",
		...(options.isDev ? ["'unsafe-eval'"] : []),
	];

	const connectSrc = ["'self'", DEFAULT_R2_CONNECT_ORIGIN];
	const mediaSrc = ["'self'", "blob:", DEFAULT_R2_CONNECT_ORIGIN];
	const customR2Origin = deriveR2Origin(options.r2Endpoint);
	if (customR2Origin && !connectSrc.includes(customR2Origin)) {
		connectSrc.push(customR2Origin);
	}
	if (customR2Origin && !mediaSrc.includes(customR2Origin)) {
		mediaSrc.push(customR2Origin);
	}

	const directives = [
		"default-src 'self'",
		`script-src ${scriptSrc.join(" ")}`,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob:",
		"font-src 'self'",
		`media-src ${mediaSrc.join(" ")}`,
		`connect-src ${connectSrc.join(" ")}`,
		"frame-ancestors 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"object-src 'none'",
		...(options.isProd ? ["upgrade-insecure-requests"] : []),
	];

	return directives.join("; ");
}

export function buildSecurityHeaders(
	options: SecurityHeadersOptions,
): SecurityHeader[] {
	const headers: SecurityHeader[] = [
		{ key: "X-Frame-Options", value: "DENY" },
		{ key: "X-Content-Type-Options", value: "nosniff" },
		{
			key: "Referrer-Policy",
			value: "strict-origin-when-cross-origin",
		},
		{
			key: "Permissions-Policy",
			value: "camera=(), microphone=(), geolocation=()",
		},
		{
			key: "Content-Security-Policy",
			value: buildCspHeader(options),
		},
	];

	if (options.isProd) {
		headers.push({
			key: "Strict-Transport-Security",
			value: "max-age=63072000; includeSubDomains; preload",
		});
	}

	return headers;
}
