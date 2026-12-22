import "server-only";
import { eq } from "drizzle-orm";
import { type Database, getDb } from "@/db";
import { users } from "@/db/schema";

export const DEV_USER_EMAIL = "demo@duepod.edu";
export const DEV_USER_USERNAME = "xX_demo_Xx";

export interface SessionUser {
	id: string;
	email: string;
	username: string;
}

export class DevSessionDisabledError extends Error {
	constructor() {
		super("Temporary dev user lookup is disabled in production.");
		this.name = "DevSessionDisabledError";
	}
}

export class DevUserNotFoundError extends Error {
	constructor() {
		super("Dev user not found. Run `pnpm db:seed` to initialize local data.");
		this.name = "DevUserNotFoundError";
	}
}

/**
 * Temporary Slice 1 session lookup backed by the seeded local dev user.
 * Fails fast in production so real auth must replace this before deployment.
 */
export async function getCurrentUser(db?: Database): Promise<SessionUser> {
	if (process.env.NODE_ENV === "production") {
		throw new DevSessionDisabledError();
	}

	const client = db ?? getDb();
	const [user] = await client
		.select({
			id: users.id,
			email: users.email,
			username: users.username,
		})
		.from(users)
		.where(eq(users.email, DEV_USER_EMAIL))
		.limit(1);

	if (!user) {
		throw new DevUserNotFoundError();
	}

	return user;
}
