import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { type Database, getDb } from "@/db";
import { calendarFeeds } from "@/db/schema";
import type { DeadlineStatus } from "@/lib/deadlines/validation";

const TOKEN_BYTES = 32;
const TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;
const LAST_ACCESSED_THROTTLE_MS = 15 * 60 * 1000;

export interface CalendarFeedMetaDTO {
	active: boolean;
	createdAt: string | null;
	lastAccessedAt: string | null;
	statusFilter: DeadlineStatus;
}

export function generateFeedToken(): string {
	return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function hashFeedToken(token: string): string {
	return createHash("sha256").update(token, "utf8").digest("hex");
}

export function parseFeedTokenParam(rawParam: string): string | null {
	const stripped = rawParam.endsWith(".ics") ? rawParam.slice(0, -4) : rawParam;
	return TOKEN_REGEX.test(stripped) ? stripped : null;
}

export async function rotateCalendarFeed(
	userId: string,
	statusFilter: DeadlineStatus = "upcoming",
	db?: Database,
): Promise<{ token: string; createdAt: string; statusFilter: DeadlineStatus }> {
	const client = db ?? getDb();
	const token = generateFeedToken();
	const tokenHash = hashFeedToken(token);
	const now = new Date();

	const [row] = await client
		.insert(calendarFeeds)
		.values({
			userId,
			tokenHash,
			statusFilter,
			lastAccessedAt: null,
			createdAt: now,
			revokedAt: null,
		})
		.onConflictDoUpdate({
			target: calendarFeeds.userId,
			set: {
				tokenHash,
				statusFilter,
				lastAccessedAt: null,
				createdAt: now,
				revokedAt: null,
			},
		})
		.returning({
			createdAt: calendarFeeds.createdAt,
			statusFilter: calendarFeeds.statusFilter,
		});

	if (!row) {
		throw new Error("Failed to create calendar feed.");
	}

	return {
		token,
		createdAt: row.createdAt.toISOString(),
		statusFilter: row.statusFilter,
	};
}

export async function getCalendarFeedMeta(
	userId: string,
	db?: Database,
): Promise<CalendarFeedMetaDTO> {
	const client = db ?? getDb();
	const [row] = await client
		.select({
			createdAt: calendarFeeds.createdAt,
			lastAccessedAt: calendarFeeds.lastAccessedAt,
			statusFilter: calendarFeeds.statusFilter,
			revokedAt: calendarFeeds.revokedAt,
		})
		.from(calendarFeeds)
		.where(eq(calendarFeeds.userId, userId))
		.limit(1);

	if (!row || row.revokedAt !== null) {
		return {
			active: false,
			createdAt: null,
			lastAccessedAt: null,
			statusFilter: "upcoming",
		};
	}

	return {
		active: true,
		createdAt: row.createdAt.toISOString(),
		lastAccessedAt: row.lastAccessedAt
			? row.lastAccessedAt.toISOString()
			: null,
		statusFilter: row.statusFilter,
	};
}

export async function revokeCalendarFeed(
	userId: string,
	db?: Database,
): Promise<boolean> {
	const client = db ?? getDb();
	const [updated] = await client
		.update(calendarFeeds)
		.set({ revokedAt: new Date() })
		.where(
			and(eq(calendarFeeds.userId, userId), isNull(calendarFeeds.revokedAt)),
		)
		.returning({ id: calendarFeeds.id });

	return Boolean(updated);
}

export async function lookupActiveCalendarFeedByHash(
	tokenHash: string,
	db?: Database,
): Promise<{
	id: string;
	userId: string;
	statusFilter: DeadlineStatus;
} | null> {
	const client = db ?? getDb();
	const [row] = await client
		.select({
			id: calendarFeeds.id,
			userId: calendarFeeds.userId,
			statusFilter: calendarFeeds.statusFilter,
		})
		.from(calendarFeeds)
		.where(
			and(
				eq(calendarFeeds.tokenHash, tokenHash),
				isNull(calendarFeeds.revokedAt),
			),
		)
		.limit(1);

	return row ?? null;
}

export async function touchCalendarFeedLastAccessed(
	feedId: string,
	now: Date = new Date(),
	db?: Database,
): Promise<void> {
	const client = db ?? getDb();
	const threshold = new Date(now.getTime() - LAST_ACCESSED_THROTTLE_MS);
	await client
		.update(calendarFeeds)
		.set({ lastAccessedAt: now })
		.where(
			and(
				eq(calendarFeeds.id, feedId),
				or(
					isNull(calendarFeeds.lastAccessedAt),
					lt(calendarFeeds.lastAccessedAt, threshold),
				),
			),
		);
}
