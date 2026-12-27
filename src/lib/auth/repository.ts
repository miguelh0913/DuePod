import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { type Database, getDb } from "@/db";
import { authTokens, courses, sessions, users } from "@/db/schema";
import { resolveMoodEmoji } from "@/lib/mood/emojis";
import {
	DEFAULT_THEME_CONFIG,
	resolveThemeConfig,
	type ThemeConfig,
} from "@/lib/theme/presets";
import { hashesEqual } from "./crypto";
import { type AuthUserDTO, MAX_OTP_ATTEMPTS } from "./validation";

export const DEFAULT_COURSE_CODE = "GENERAL";

export class UsernameTakenError extends Error {
	constructor(message = "That handle is already taken.") {
		super(message);
		this.name = "UsernameTakenError";
	}
}

function getPgErrorCode(error: unknown): string | undefined {
	if (!error || typeof error !== "object") {
		return undefined;
	}
	const record = error as { code?: unknown; cause?: unknown };
	if (typeof record.code === "string") {
		return record.code;
	}
	if (record.cause && typeof record.cause === "object") {
		const causeCode = (record.cause as { code?: unknown }).code;
		if (typeof causeCode === "string") {
			return causeCode;
		}
	}
	return undefined;
}

function generateUsername(email: string): string {
	const localPart = email.split("@")[0] ?? "student";
	const sanitized = localPart
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "_")
		.replace(/^_+|_+$/g, "")
		.slice(0, 16);
	const prefix = sanitized.length > 0 ? sanitized : "student";
	const suffix = randomBytes(2).toString("hex");
	return `${prefix}_${suffix}`;
}

export async function issueOtpToken(
	email: string,
	codeHash: string,
	expiresAt: Date,
	now: Date = new Date(),
	db?: Database,
): Promise<void> {
	const client = db ?? getDb();
	const normalizedEmail = email.trim().toLowerCase();

	await client.transaction(async (tx) => {
		await tx
			.update(authTokens)
			.set({ consumedAt: now })
			.where(
				and(
					eq(authTokens.email, normalizedEmail),
					isNull(authTokens.consumedAt),
				),
			);

		await tx.insert(authTokens).values({
			email: normalizedEmail,
			codeHash,
			attempts: 0,
			expiresAt,
		});
	});
}

export async function consumeOtpToken(
	email: string,
	codeHash: string,
	now: Date = new Date(),
	db?: Database,
): Promise<boolean> {
	const client = db ?? getDb();
	const normalizedEmail = email.trim().toLowerCase();

	const [active] = await client
		.select({ id: authTokens.id })
		.from(authTokens)
		.where(
			and(
				eq(authTokens.email, normalizedEmail),
				isNull(authTokens.consumedAt),
				gt(authTokens.expiresAt, now),
				lt(authTokens.attempts, MAX_OTP_ATTEMPTS),
			),
		)
		.orderBy(desc(authTokens.createdAt))
		.limit(1);

	if (!active) {
		return false;
	}

	// Reserve an attempt slot atomically in SQL so concurrent requests cannot race past MAX_OTP_ATTEMPTS.
	const [claimed] = await client
		.update(authTokens)
		.set({
			attempts: sql`${authTokens.attempts} + 1`,
		})
		.where(
			and(
				eq(authTokens.id, active.id),
				isNull(authTokens.consumedAt),
				gt(authTokens.expiresAt, now),
				lt(authTokens.attempts, MAX_OTP_ATTEMPTS),
			),
		)
		.returning({
			id: authTokens.id,
			codeHash: authTokens.codeHash,
		});

	if (!claimed) {
		return false;
	}

	if (!hashesEqual(claimed.codeHash, codeHash)) {
		return false;
	}

	const [consumed] = await client
		.update(authTokens)
		.set({ consumedAt: now })
		.where(
			and(
				eq(authTokens.id, claimed.id),
				isNull(authTokens.consumedAt),
				gt(authTokens.expiresAt, now),
			),
		)
		.returning({ id: authTokens.id });

	return Boolean(consumed);
}

export async function findOrCreateUserByEmail(
	email: string,
	db?: Database,
): Promise<AuthUserDTO> {
	const client = db ?? getDb();
	const normalizedEmail = email.trim().toLowerCase();

	const [existing] = await client
		.select({
			id: users.id,
			email: users.email,
			username: users.username,
			moodEmoji: users.moodEmoji,
			themeConfig: users.themeConfig,
		})
		.from(users)
		.where(eq(users.email, normalizedEmail))
		.limit(1);

	if (existing) {
		return {
			id: existing.id,
			email: existing.email,
			username: existing.username,
			moodEmoji: resolveMoodEmoji(existing.moodEmoji),
			themeConfig: resolveThemeConfig(existing.themeConfig),
		};
	}

	for (let attempt = 0; attempt < 5; attempt += 1) {
		const username = generateUsername(normalizedEmail);
		try {
			const createdOrExisting = await client.transaction(async (tx) => {
				const [inserted] = await tx
					.insert(users)
					.values({
						email: normalizedEmail,
						username,
						themeConfig: { ...DEFAULT_THEME_CONFIG },
					})
					.returning({
						id: users.id,
						email: users.email,
						username: users.username,
						moodEmoji: users.moodEmoji,
						themeConfig: users.themeConfig,
					});

				if (!inserted) {
					throw new Error("Failed to create user.");
				}

				await tx.insert(courses).values({
					userId: inserted.id,
					code: DEFAULT_COURSE_CODE,
				});

				return {
					id: inserted.id,
					email: inserted.email,
					username: inserted.username,
					moodEmoji: resolveMoodEmoji(inserted.moodEmoji),
					themeConfig: resolveThemeConfig(inserted.themeConfig),
				};
			});

			return createdOrExisting;
		} catch (error) {
			if (getPgErrorCode(error) !== "23505") {
				throw error;
			}

			// Handle concurrent first sign-in for the same email, otherwise retry on username collision.
			const [concurrentUser] = await client
				.select({
					id: users.id,
					email: users.email,
					username: users.username,
					moodEmoji: users.moodEmoji,
					themeConfig: users.themeConfig,
				})
				.from(users)
				.where(eq(users.email, normalizedEmail))
				.limit(1);

			if (concurrentUser) {
				return {
					id: concurrentUser.id,
					email: concurrentUser.email,
					username: concurrentUser.username,
					moodEmoji: resolveMoodEmoji(concurrentUser.moodEmoji),
					themeConfig: resolveThemeConfig(concurrentUser.themeConfig),
				};
			}
		}
	}

	throw new Error("Failed to provision unique username after multiple tries.");
}

export async function createSession(
	userId: string,
	tokenHash: string,
	expiresAt: Date,
	db?: Database,
): Promise<void> {
	const client = db ?? getDb();
	await client.insert(sessions).values({
		userId,
		tokenHash,
		expiresAt,
	});
}

export async function getSessionUserByTokenHash(
	tokenHash: string,
	now: Date = new Date(),
	db?: Database,
): Promise<AuthUserDTO | null> {
	const client = db ?? getDb();
	const [row] = await client
		.select({
			id: users.id,
			email: users.email,
			username: users.username,
			moodEmoji: users.moodEmoji,
			themeConfig: users.themeConfig,
		})
		.from(sessions)
		.innerJoin(users, eq(sessions.userId, users.id))
		.where(
			and(
				eq(sessions.tokenHash, tokenHash),
				isNull(sessions.revokedAt),
				gt(sessions.expiresAt, now),
			),
		)
		.limit(1);

	if (!row) {
		return null;
	}

	return {
		id: row.id,
		email: row.email,
		username: row.username,
		moodEmoji: resolveMoodEmoji(row.moodEmoji),
		themeConfig: resolveThemeConfig(row.themeConfig),
	};
}

export async function updateUserMoodEmoji(
	userId: string,
	moodEmoji: string | null,
	db?: Database,
): Promise<{ found: boolean; moodEmoji: string | null }> {
	const client = db ?? getDb();
	const normalized = resolveMoodEmoji(moodEmoji);

	const [updated] = await client
		.update(users)
		.set({ moodEmoji: normalized })
		.where(eq(users.id, userId))
		.returning({ moodEmoji: users.moodEmoji });

	if (!updated) {
		return { found: false, moodEmoji: null };
	}

	return { found: true, moodEmoji: resolveMoodEmoji(updated.moodEmoji) };
}

export async function updateUserThemeConfig(
	userId: string,
	themeConfig: ThemeConfig,
	db?: Database,
): Promise<ThemeConfig | null> {
	const client = db ?? getDb();
	const normalized = resolveThemeConfig(themeConfig);

	const [updated] = await client
		.update(users)
		.set({ themeConfig: normalized })
		.where(eq(users.id, userId))
		.returning({ themeConfig: users.themeConfig });

	if (!updated) {
		return null;
	}

	return resolveThemeConfig(updated.themeConfig);
}

export async function updateUserUsername(
	userId: string,
	username: string,
	db?: Database,
): Promise<string | null> {
	const client = db ?? getDb();

	try {
		const [updated] = await client
			.update(users)
			.set({ username })
			.where(eq(users.id, userId))
			.returning({ username: users.username });

		return updated?.username ?? null;
	} catch (error) {
		if (getPgErrorCode(error) === "23505") {
			throw new UsernameTakenError();
		}
		throw error;
	}
}

export async function revokeSessionByTokenHash(
	tokenHash: string,
	now: Date = new Date(),
	db?: Database,
): Promise<void> {
	const client = db ?? getDb();
	await client
		.update(sessions)
		.set({ revokedAt: now })
		.where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)));
}
