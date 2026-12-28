import { describe, expect, it } from "vitest";
import { computeCourseWeights } from "./weights";

describe("computeCourseWeights", () => {
	it("returns zeroed under state when a course has no deadlines", () => {
		expect(computeCourseWeights("c1", [])).toEqual({
			survivedPct: 0,
			upcomingPct: 0,
			totalPct: 0,
			remainingPct: 100,
			state: "under",
		});
	});

	it("separates survived and upcoming weights and ignores other courses", () => {
		const summary = computeCourseWeights("c1", [
			{ courseId: "c1", weightPct: 20, status: "survived" },
			{ courseId: "c1", weightPct: 35.5, status: "upcoming" },
			{ courseId: "c2", weightPct: 50, status: "upcoming" },
		]);
		expect(summary).toEqual({
			survivedPct: 20,
			upcomingPct: 35.5,
			totalPct: 55.5,
			remainingPct: 44.5,
			state: "under",
		});
	});

	it("marks total within epsilon of 100 as exact", () => {
		const summary = computeCourseWeights("c1", [
			{ courseId: "c1", weightPct: 33.33, status: "survived" },
			{ courseId: "c1", weightPct: 33.33, status: "upcoming" },
			{ courseId: "c1", weightPct: 33.34, status: "upcoming" },
		]);
		expect(summary.state).toBe("exact");
		expect(summary.totalPct).toBe(100);
		expect(summary.remainingPct).toBe(0);
	});

	it("flags totals above 100 as over", () => {
		const summary = computeCourseWeights("c1", [
			{ courseId: "c1", weightPct: 60, status: "survived" },
			{ courseId: "c1", weightPct: 55, status: "upcoming" },
		]);
		expect(summary.state).toBe("over");
		expect(summary.totalPct).toBe(115);
		expect(summary.remainingPct).toBe(0);
	});

	it("keeps state consistent with rounded display percentages", () => {
		expect(
			computeCourseWeights("c1", [
				{ courseId: "c1", weightPct: 100.04, status: "upcoming" },
			]),
		).toMatchObject({ totalPct: 100, state: "exact", remainingPct: 0 });
		expect(
			computeCourseWeights("c1", [
				{ courseId: "c1", weightPct: 99.96, status: "upcoming" },
			]),
		).toMatchObject({ totalPct: 100, state: "exact", remainingPct: 0 });
	});
});
