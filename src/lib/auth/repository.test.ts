import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import { hashOtpCode } from "./crypto";
import {
	consumeOtpToken,
	DEFAULT_COURSE_CODE,
	findOrCreateUserByEmail,
	UsernameTakenError,
	updateUserUsername,
} from "./repository";
import { MAX_OTP_ATTEMPTS } from "./validation";

function makeOtpDb(options: {
	activeRow?: { id: string } | undefined;
	claimedRow?: { id: string; codeHash: string } | undefined;
	consumedRow?: { id: string } | undefined;
}) {
	const selectChain = {
		from: vi.fn().mockReturnThis(),
		where: vi.fn().mockReturnThis(),
		orderBy: vi.fn().mockReturnThis(),
		limit: vi
			.fn()
			.mockResolvedValue(options.activeRow ? [options.activeRow] : []),
	};

	const updateCalls: Array<{ setArg: unknown }> = [];
	const updateResults = [
		options.claimedRow ? [options.claimedRow] : [],
		options.consumedRow ? [options.consumedRow] : [],
	];
	let updateIndex = 0;

	const update = vi.fn(() => ({
		set: vi.fn((setArg: unknown) => {
			updateCalls.push({ setArg });
			const current = updateResults[updateIndex++] ?? [];
			return {
				where: vi.fn(() => ({
					returning: vi.fn().mockResolvedValue(current),
				})),
			};
		}),
	}));

	return {
		db: {
			select: vi.fn(() => selectChain),
			update,
		} as unknown as Database,
		updateCalls,
		update,
	};
}

describe("auth repository", () => {
	it("returns false when no active unexpired token exists", async () => {
		const { db, update } = makeOtpDb({ activeRow: undefined });

		const result = await consumeOtpToken(
			"student@mit.edu",
			hashOtpCode("student@mit.edu", "123456"),
			new Date(),
			db,
		);

		expect(result).toBe(false);
		expect(update).not.toHaveBeenCalled();
	});

	it("atomically reserves an attempt and fails on mismatch without consuming", async () => {
		const correctHash = hashOtpCode("student@mit.edu", "111111");
		const wrongHash = hashOtpCode("student@mit.edu", "999999");
		const { db, update, updateCalls } = makeOtpDb({
			activeRow: { id: "tok-1" },
			claimedRow: { id: "tok-1", codeHash: correctHash },
		});

		const result = await consumeOtpToken(
			"student@mit.edu",
			wrongHash,
			new Date(),
			db,
		);

		expect(result).toBe(false);
		expect(update).toHaveBeenCalledTimes(1);
		expect(updateCalls[0]?.setArg).toHaveProperty("attempts");
	});

	it("returns false when concurrent attempts exhausted MAX_OTP_ATTEMPTS", async () => {
		const { db, update } = makeOtpDb({
			activeRow: { id: "tok-1" },
			claimedRow: undefined,
		});

		const result = await consumeOtpToken(
			"student@mit.edu",
			hashOtpCode("student@mit.edu", "111111"),
			new Date(),
			db,
		);

		expect(result).toBe(false);
		expect(update).toHaveBeenCalledTimes(1);
		expect(MAX_OTP_ATTEMPTS).toBe(5);
	});

	it("returns false on single-use replay when consume update returns 0 rows", async () => {
		const codeHash = hashOtpCode("student@mit.edu", "123456");
		const { db, update } = makeOtpDb({
			activeRow: { id: "tok-1" },
			claimedRow: { id: "tok-1", codeHash },
			consumedRow: undefined,
		});

		const result = await consumeOtpToken(
			"student@mit.edu",
			codeHash,
			new Date(),
			db,
		);

		expect(result).toBe(false);
		expect(update).toHaveBeenCalledTimes(2);
	});

	it("returns true when OTP matches and is consumed atomically", async () => {
		const codeHash = hashOtpCode("student@mit.edu", "123456");
		const { db, update, updateCalls } = makeOtpDb({
			activeRow: { id: "tok-1" },
			claimedRow: { id: "tok-1", codeHash },
			consumedRow: { id: "tok-1" },
		});

		const now = new Date("2026-12-22T12:00:00.000Z");
		const result = await consumeOtpToken("student@mit.edu", codeHash, now, db);

		expect(result).toBe(true);
		expect(update).toHaveBeenCalledTimes(2);
		expect(updateCalls[1]?.setArg).toEqual({ consumedAt: now });
	});

	it("creates a new user and provisions the GENERAL default course", async () => {
		const createdUser = {
			id: "11111111-1111-4111-8111-111111111111",
			email: "newbie@mit.edu",
			username: "newbie_abcd",
			moodEmoji: null,
			themeConfig: { preset: "emo-dark" as const, scanlines: true },
		};
		const insertedValues: unknown[] = [];

		const tx = {
			insert: vi.fn(() => ({
				values: vi.fn((vals: unknown) => {
					insertedValues.push(vals);
					return {
						returning: vi.fn().mockResolvedValue([createdUser]),
					};
				}),
			})),
		};

		const db = {
			select: vi.fn(() => ({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				limit: vi.fn().mockResolvedValue([]),
			})),
			transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
				fn(tx),
			),
		} as unknown as Database;

		const user = await findOrCreateUserByEmail("Newbie@MIT.EDU", db);

		expect(user).toEqual(createdUser);
		expect(insertedValues).toHaveLength(2);
		expect(insertedValues[0]).toMatchObject({ email: "newbie@mit.edu" });
		expect(insertedValues[1]).toEqual({
			userId: createdUser.id,
			code: DEFAULT_COURSE_CODE,
		});
	});

	it("updates username scoped by userId and returns null when missing", async () => {
		const dbFound = {
			update: vi.fn(() => ({
				set: vi.fn(() => ({
					where: vi.fn(() => ({
						returning: vi.fn().mockResolvedValue([{ username: "xX_emo_Xx" }]),
					})),
				})),
			})),
		} as unknown as Database;

		expect(await updateUserUsername("user-1", "xX_emo_Xx", dbFound)).toBe(
			"xX_emo_Xx",
		);

		const dbMissing = {
			update: vi.fn(() => ({
				set: vi.fn(() => ({
					where: vi.fn(() => ({
						returning: vi.fn().mockResolvedValue([]),
					})),
				})),
			})),
		} as unknown as Database;

		expect(
			await updateUserUsername("user-1", "xX_emo_Xx", dbMissing),
		).toBeNull();
	});

	it("maps Postgres unique violation (23505) to UsernameTakenError", async () => {
		const pgError = Object.assign(new Error("duplicate key"), {
			cause: { code: "23505" },
		});
		const db = {
			update: vi.fn(() => ({
				set: vi.fn(() => ({
					where: vi.fn(() => ({
						returning: vi.fn().mockRejectedValue(pgError),
					})),
				})),
			})),
		} as unknown as Database;

		await expect(
			updateUserUsername("user-1", "xX_taken_Xx", db),
		).rejects.toBeInstanceOf(UsernameTakenError);
	});
});
