import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import { serializeDeadlinesToIcs } from "./ics";
import {
	generateFeedToken,
	getCalendarFeedMeta,
	hashFeedToken,
	parseFeedTokenParam,
	revokeCalendarFeed,
	rotateCalendarFeed,
} from "./repository";

const USER_ID = "11111111-1111-4111-8111-111111111111";

describe("calendar feed repository & token helpers", () => {
	it("generates 43-char base64url tokens and validates optional .ics suffix", () => {
		const token = generateFeedToken();
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(parseFeedTokenParam(token)).toBe(token);
		expect(parseFeedTokenParam(`${token}.ics`)).toBe(token);
		expect(parseFeedTokenParam("too-short")).toBeNull();
		expect(parseFeedTokenParam(`${token}.txt`)).toBeNull();
		expect(hashFeedToken(token)).toMatch(/^[0-9a-f]{64}$/);
		expect(hashFeedToken(token)).not.toBe(token);
	});

	it("rotateCalendarFeed stores only tokenHash and returns raw token once", async () => {
		const now = new Date("2026-12-28T12:00:00.000Z");
		let capturedValues: Record<string, unknown> = {};
		const db = {
			insert: vi.fn(() => ({
				values: vi.fn((vals: Record<string, unknown>) => {
					capturedValues = vals;
					return {
						onConflictDoUpdate: vi.fn(() => ({
							returning: vi
								.fn()
								.mockResolvedValue([
									{ createdAt: now, statusFilter: "upcoming" },
								]),
						})),
					};
				}),
			})),
		} as unknown as Database;

		const created = await rotateCalendarFeed(USER_ID, "upcoming", db);
		expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(capturedValues.userId).toBe(USER_ID);
		expect(capturedValues.tokenHash).toBe(hashFeedToken(created.token));
		expect(capturedValues.tokenHash).not.toBe(created.token);
	});

	it("getCalendarFeedMeta hides revoked feeds and never returns tokenHash", async () => {
		const makeDb = (row: Record<string, unknown> | null) =>
			({
				select: vi.fn(() => ({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					limit: vi.fn().mockResolvedValue(row ? [row] : []),
				})),
			}) as unknown as Database;

		const inactive = await getCalendarFeedMeta(
			USER_ID,
			makeDb({
				createdAt: new Date("2026-12-28T00:00:00.000Z"),
				lastAccessedAt: null,
				statusFilter: "upcoming",
				revokedAt: new Date("2026-12-28T01:00:00.000Z"),
			}),
		);
		expect(inactive).toEqual({
			active: false,
			createdAt: null,
			lastAccessedAt: null,
			statusFilter: "upcoming",
		});

		const active = await getCalendarFeedMeta(
			USER_ID,
			makeDb({
				createdAt: new Date("2026-12-28T00:00:00.000Z"),
				lastAccessedAt: new Date("2026-12-28T02:00:00.000Z"),
				statusFilter: "upcoming",
				revokedAt: null,
			}),
		);
		expect(active.active).toBe(true);
		expect(active).not.toHaveProperty("tokenHash");
	});

	it("revokeCalendarFeed returns true when a row is revoked", async () => {
		const db = {
			update: vi.fn(() => ({
				set: vi.fn(() => ({
					where: vi.fn(() => ({
						returning: vi.fn().mockResolvedValue([{ id: "feed-1" }]),
					})),
				})),
			})),
		} as unknown as Database;
		expect(await revokeCalendarFeed(USER_ID, db)).toBe(true);
	});

	it("serializeDeadlinesToIcs includes refresh headers when refreshIntervalHours is set", () => {
		const ics = serializeDeadlinesToIcs([], { refreshIntervalHours: 1 });
		expect(ics).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n");
		expect(ics).toContain("X-PUBLISHED-TTL:PT1H\r\n");
	});
});
