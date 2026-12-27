import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres, { type Sql } from "postgres";

export const E2E_EMAIL_DOMAIN = "@e2e.duepod.edu";
export const DEV_SESSION_COOKIE_NAME = "duepod_session";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

let cachedSql: Sql | null = null;

function readDatabaseUrl(): string {
	const fromEnv = process.env.DATABASE_URL?.trim();
	if (fromEnv) {
		return fromEnv;
	}

	const envLocalPath = path.join(process.cwd(), ".env.local");
	if (existsSync(envLocalPath)) {
		const content = readFileSync(envLocalPath, "utf8");
		for (const line of content.split(/\r?\n/)) {
			const trimmed = line.trim();
			if (!trimmed || trimmed.startsWith("#")) continue;
			if (trimmed.startsWith("DATABASE_URL=")) {
				const value = trimmed.slice("DATABASE_URL=".length).trim();
				return value.replace(/^["']|["']$/g, "");
			}
		}
	}

	throw new Error(
		"DATABASE_URL must be set (in env or .env.local) for E2E database helpers.",
	);
}

export function getE2eSql(): Sql {
	if (!cachedSql) {
		cachedSql = postgres(readDatabaseUrl(), { max: 2 });
	}
	return cachedSql;
}

export async function closeE2eDb(): Promise<void> {
	if (cachedSql) {
		await cachedSql.end({ timeout: 5 });
		cachedSql = null;
	}
}

export async function cleanupE2eUsers(): Promise<void> {
	const sql = getE2eSql();
	const pattern = `%${E2E_EMAIL_DOMAIN}`;
	await sql`DELETE FROM auth_tokens WHERE email LIKE ${pattern}`;
	await sql`DELETE FROM users WHERE email LIKE ${pattern}`;
}

export async function deleteE2eUserByEmail(email: string): Promise<void> {
	const normalized = email.trim().toLowerCase();
	if (!normalized.endsWith(E2E_EMAIL_DOMAIN)) {
		throw new Error(`Refusing to delete non-E2E email: ${normalized}`);
	}
	const sql = getE2eSql();
	await sql`DELETE FROM auth_tokens WHERE email = ${normalized}`;
	await sql`DELETE FROM users WHERE email = ${normalized}`;
}

export interface SeededE2eSession {
	userId: string;
	email: string;
	username: string;
	courseId: string;
	courseCode: string;
	sessionToken: string;
}

export async function seedE2eUserWithSession(
	emailPrefix: string,
	options: {
		courseCode?: string;
		professor?: string | null;
		term?: string | null;
	} = {},
): Promise<SeededE2eSession> {
	const normalizedPrefix = emailPrefix
		.toLowerCase()
		.replace(/[^a-z0-9-]+/g, "-");
	const uniqueSuffix = randomBytes(3).toString("hex");
	const email = `${normalizedPrefix}-${uniqueSuffix}${E2E_EMAIL_DOMAIN}`;
	const username = `${normalizedPrefix.slice(0, 14).replace(/-+$/g, "")}_${uniqueSuffix}`;
	const courseCode = options.courseCode ?? "GENERAL";
	const defaultTheme = JSON.stringify({
		preset: "aero-glass",
		scanlines: false,
	});

	const sql = getE2eSql();
	const [user] = await sql<{ id: string }[]>`
		INSERT INTO users (email, username, theme_config)
		VALUES (${email}, ${username}, ${defaultTheme}::jsonb)
		RETURNING id
	`;
	if (!user) {
		throw new Error("Failed to seed E2E user.");
	}

	const [course] = await sql<{ id: string }[]>`
		INSERT INTO courses (user_id, code, professor, term)
		VALUES (${user.id}, ${courseCode}, ${options.professor ?? null}, ${options.term ?? null})
		RETURNING id
	`;
	if (!course) {
		throw new Error("Failed to seed E2E default course.");
	}

	const rawToken = randomBytes(32).toString("base64url");
	const tokenHash = createHash("sha256").update(rawToken, "utf8").digest("hex");
	const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

	await sql`
		INSERT INTO sessions (user_id, token_hash, expires_at)
		VALUES (${user.id}, ${tokenHash}, ${expiresAt})
	`;

	return {
		userId: user.id,
		email,
		username,
		courseId: course.id,
		courseCode,
		sessionToken: rawToken,
	};
}

export function buildE2eSessionCookie(
	sessionToken: string,
	baseUrl: string = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000",
) {
	const url = new URL(baseUrl);
	return {
		name: DEV_SESSION_COOKIE_NAME,
		value: sessionToken,
		domain: url.hostname,
		path: "/",
		httpOnly: true,
		sameSite: "Lax" as const,
		secure: false,
	};
}
