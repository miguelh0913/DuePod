import type { NextConfig } from "next";
import { buildSecurityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
	/* config options here */
	cacheComponents: true,
	partialPrefetching: true,
	turbopack: {
		rules: {
			"*.css": {
				loaders: ["@tailwindcss/turbopack"],
				as: "*.css",
			},
		},
	},
	async headers() {
		return [
			{
				source: "/(.*)",
				headers: buildSecurityHeaders({
					isProd: process.env.NODE_ENV === "production",
					isDev: process.env.NODE_ENV === "development",
					r2Endpoint: process.env.R2_ENDPOINT,
				}),
			},
		];
	},
};

export default nextConfig;
