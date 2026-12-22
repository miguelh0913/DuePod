import "server-only";
import { cookies } from "next/headers";
import type { Database } from "@/db";
import { getSessionCookieName } from "./cookies";
import { hashSessionToken } from "./crypto";
import { getSessionUserByTokenHash } from "./repository";
import type { AuthUserDTO } from "./validation";

export type SessionUser = AuthUserDTO;

export class UnauthenticatedError extends Error {
	constructor(message = "Authentication required.") {
		super(message);
		this.name = "UnauthenticatedError";
	}
}

export async function getSessionUser(
	db?: Database,
): Promise<SessionUser | null> {
	const cookieStore = await cookies();
	const rawToken = cookieStore.get(getSessionCookieName())?.value;
	if (!rawToken) {
		return null;
	}

	const tokenHash = hashSessionToken(rawToken);
	return getSessionUserByTokenHash(tokenHash, new Date(), db);
}

export async function getCurrentUser(db?: Database): Promise<SessionUser> {
	const user = await getSessionUser(db);
	if (!user) {
		throw new UnauthenticatedError();
	}
	return user;
}
