import { describe, expect, it } from "vitest";
import {
	createDeadlineSchema,
	deadlineIdParamSchema,
	listDeadlinesQuerySchema,
	updateDeadlineSchema,
} from "./validation";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("createDeadlineSchema", () => {
	it("accepts all deadline types, fractional weights, and 0/100 boundaries", () => {
		const cases = [
			{ type: "exam", weightPct: 0 },
			{ type: "lab", weightPct: 12.5 },
			{ type: "project", weightPct: 37.25 },
			{ type: "quiz", weightPct: 100 },
		] as const;

		for (const item of cases) {
			const result = createDeadlineSchema.safeParse({
				title: "Midterm",
				type: item.type,
				dueAt: "2026-10-15T18:00:00.000Z",
				weightPct: item.weightPct,
				courseId: VALID_UUID,
			});
			expect(result.success).toBe(true);
		}
	});

	it("trims whitespace on title and rejects empty or >200-char titles", () => {
		const trimmed = createDeadlineSchema.safeParse({
			title: "  Lab Report 1  ",
			type: "lab",
			dueAt: "2026-10-15T18:00:00.000Z",
			weightPct: 15,
		});
		expect(trimmed.success).toBe(true);
		if (trimmed.success) {
			expect(trimmed.data.title).toBe("Lab Report 1");
		}

		expect(
			createDeadlineSchema.safeParse({
				title: "   ",
				type: "lab",
				dueAt: "2026-10-15T18:00:00.000Z",
				weightPct: 15,
			}).success,
		).toBe(false);

		expect(
			createDeadlineSchema.safeParse({
				title: "a".repeat(201),
				type: "lab",
				dueAt: "2026-10-15T18:00:00.000Z",
				weightPct: 15,
			}).success,
		).toBe(false);
	});

	it("rejects invalid type, non-ISO dueAt, and out-of-range or NaN weightPct", () => {
		const base = {
			title: "Quiz 1",
			type: "quiz",
			dueAt: "2026-10-15T18:00:00.000Z",
			weightPct: 10,
		};

		expect(
			createDeadlineSchema.safeParse({ ...base, type: "essay" }).success,
		).toBe(false);
		expect(
			createDeadlineSchema.safeParse({ ...base, dueAt: "2026-10-15T18:00" })
				.success,
		).toBe(false);
		expect(
			createDeadlineSchema.safeParse({ ...base, dueAt: "not-a-date" }).success,
		).toBe(false);
		expect(
			createDeadlineSchema.safeParse({ ...base, weightPct: -1 }).success,
		).toBe(false);
		expect(
			createDeadlineSchema.safeParse({ ...base, weightPct: 101 }).success,
		).toBe(false);
		expect(
			createDeadlineSchema.safeParse({ ...base, weightPct: Number.NaN })
				.success,
		).toBe(false);
	});

	it("rejects non-UUID courseId when provided", () => {
		const result = createDeadlineSchema.safeParse({
			title: "Final Project",
			type: "project",
			dueAt: "2026-12-10T23:59:00.000Z",
			weightPct: 25,
			courseId: "not-a-uuid",
		});
		expect(result.success).toBe(false);
	});
});

describe("listDeadlinesQuerySchema", () => {
	it("allows omitted status, upcoming, and survived, and rejects unknown values", () => {
		expect(listDeadlinesQuerySchema.safeParse({}).success).toBe(true);
		expect(
			listDeadlinesQuerySchema.safeParse({ status: "upcoming" }).success,
		).toBe(true);
		expect(
			listDeadlinesQuerySchema.safeParse({ status: "survived" }).success,
		).toBe(true);
		expect(
			listDeadlinesQuerySchema.safeParse({ status: "archived" }).success,
		).toBe(false);
	});
});

describe("deadlineIdParamSchema", () => {
	it("accepts a valid UUID and rejects invalid ids", () => {
		expect(deadlineIdParamSchema.safeParse({ id: VALID_UUID }).success).toBe(
			true,
		);
		expect(deadlineIdParamSchema.safeParse({ id: "not-a-uuid" }).success).toBe(
			false,
		);
		expect(deadlineIdParamSchema.safeParse({ id: "" }).success).toBe(false);
	});
});

describe("updateDeadlineSchema", () => {
	it("accepts status or editable deadline fields and rejects empty or unknown fields", () => {
		expect(updateDeadlineSchema.safeParse({ status: "upcoming" }).success).toBe(
			true,
		);
		expect(updateDeadlineSchema.safeParse({ status: "survived" }).success).toBe(
			true,
		);
		expect(
			updateDeadlineSchema.safeParse({
				title: "  Updated Exam  ",
				type: "exam",
				dueAt: "2026-10-20T18:00:00.000Z",
				weightPct: 30,
				courseId: VALID_UUID,
			}).success,
		).toBe(true);
		expect(
			updateDeadlineSchema.safeParse({ title: "Only title" }).success,
		).toBe(true);
		expect(updateDeadlineSchema.safeParse({}).success).toBe(false);
		expect(updateDeadlineSchema.safeParse({ status: "archived" }).success).toBe(
			false,
		);
		expect(updateDeadlineSchema.safeParse({ weightPct: 120 }).success).toBe(
			false,
		);
		expect(updateDeadlineSchema.safeParse({ weightPct: -1 }).success).toBe(
			false,
		);
		expect(
			updateDeadlineSchema.safeParse({ weightPct: Number.NaN }).success,
		).toBe(false);
		expect(
			updateDeadlineSchema.safeParse({ dueAt: "not-a-date" }).success,
		).toBe(false);
		expect(updateDeadlineSchema.safeParse({ type: "essay" }).success).toBe(
			false,
		);
		expect(updateDeadlineSchema.safeParse({ courseId: "bad" }).success).toBe(
			false,
		);
		expect(
			updateDeadlineSchema.safeParse({ title: "a".repeat(201) }).success,
		).toBe(false);
		expect(updateDeadlineSchema.safeParse({ title: "   " }).success).toBe(
			false,
		);
		expect(
			updateDeadlineSchema.safeParse({
				status: "survived",
				userId: VALID_UUID,
			}).success,
		).toBe(false);
		expect(
			updateDeadlineSchema.safeParse({
				title: "Exam",
				extra: "nope",
			}).success,
		).toBe(false);
	});
});
