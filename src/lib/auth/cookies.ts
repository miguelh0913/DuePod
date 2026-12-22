import "server-only";
import type { NextResponse } from "next/server";

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

export const DEV_SESSION_COOKIE_NAME = "duepod_session";
export const PROD_SESSION_COOKIE_NAME = "__Host-duepod_session";

export function isProductionCookieEnv(): boolean {
	return process.env.NODE_ENV === "production";
}

export function getSessionCookieName(): string {
	return isProductionCookieEnv()
		? PROD_SESSION_COOKIE_NAME
		: DEV_SESSION_COOKIE_NAME;
}

export function setSessionCookie(
	response: NextResponse,
	rawToken: string,
): void {
	response.cookies.set(getSessionCookieName(), rawToken, {
		httpOnly: true,
		sameSite: "lax",
		path: "/",
		secure: isProductionCookieEnv(),
		maxAge: SESSION_TTL_SECONDS,
	});
}

export function clearSessionCookie(response: NextResponse): void {
	response.cookies.set(getSessionCookieName(), "", {
		httpOnly: true,
		sameSite: "lax",
		path: "/",
		secure: isProductionCookieEnv(),
		maxAge: 0,
	});
}
