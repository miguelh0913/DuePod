import { describe, expect, it } from "vitest";
import {
	buildCspHeader,
	buildSecurityHeaders,
	deriveR2Origin,
} from "./security-headers";

function getHeaderMap(headers: Array<{ key: string; value: string }>) {
	return new Map(headers.map((header) => [header.key, header.value]));
}

describe("security-headers", () => {
	it("derives valid HTTPS origin from custom R2_ENDPOINT and rejects invalid/http URLs", () => {
		expect(deriveR2Origin("https://custom-r2.example.com/bucket")).toBe(
			"https://custom-r2.example.com",
		);
		expect(deriveR2Origin("http://insecure.example.com")).toBeNull();
		expect(deriveR2Origin("not-a-url")).toBeNull();
		expect(deriveR2Origin("")).toBeNull();
		expect(deriveR2Origin(undefined)).toBeNull();
	});

	it("emits hardened production headers including HSTS and upgrade-insecure-requests", () => {
		const map = getHeaderMap(
			buildSecurityHeaders({
				isProd: true,
				isDev: false,
				r2Endpoint: "https://eu.r2.example.com/syllabi",
			}),
		);

		expect(map.get("X-Frame-Options")).toBe("DENY");
		expect(map.get("X-Content-Type-Options")).toBe("nosniff");
		expect(map.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
		expect(map.get("Permissions-Policy")).toBe(
			"camera=(), microphone=(), geolocation=()",
		);
		expect(map.get("Strict-Transport-Security")).toBe(
			"max-age=63072000; includeSubDomains; preload",
		);

		const csp = map.get("Content-Security-Policy") ?? "";
		expect(csp).toContain("default-src 'self'");
		expect(csp).toContain("script-src 'self' 'unsafe-inline'");
		expect(csp).not.toContain("'unsafe-eval'");
		expect(csp).toContain("style-src 'self' 'unsafe-inline'");
		expect(csp).toContain("img-src 'self' data: blob:");
		expect(csp).toContain("font-src 'self'");
		expect(csp).toContain(
			"media-src 'self' blob: https://*.r2.cloudflarestorage.com https://eu.r2.example.com",
		);
		expect(csp).toContain(
			"connect-src 'self' https://*.r2.cloudflarestorage.com https://eu.r2.example.com",
		);
		expect(csp).toContain("frame-ancestors 'none'");
		expect(csp).toContain("base-uri 'self'");
		expect(csp).toContain("form-action 'self'");
		expect(csp).toContain("object-src 'none'");
		expect(csp).toContain("upgrade-insecure-requests");
	});

	it("omits HSTS and upgrade-insecure-requests in dev while allowing unsafe-eval", () => {
		const map = getHeaderMap(
			buildSecurityHeaders({
				isProd: false,
				isDev: true,
			}),
		);

		expect(map.has("Strict-Transport-Security")).toBe(false);
		const csp = map.get("Content-Security-Policy") ?? "";
		expect(csp).toContain("'unsafe-eval'");
		expect(csp).not.toContain("upgrade-insecure-requests");
	});

	it("omits invalid R2_ENDPOINT from connect-src", () => {
		const csp = buildCspHeader({
			isProd: true,
			isDev: false,
			r2Endpoint: "http://evil.example.com",
		});

		expect(csp).toContain(
			"connect-src 'self' https://*.r2.cloudflarestorage.com",
		);
		expect(csp).not.toContain("evil.example.com");
	});
});
