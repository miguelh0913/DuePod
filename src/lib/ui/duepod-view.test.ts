import { describe, expect, it } from "vitest";
import type { DeadlineDTO } from "@/lib/deadlines/validation";
import {
	computeWheelStep,
	nextView,
	normalizeAngleDelta,
	partitionDeadlines,
	wrapIndex,
} from "./duepod-view";

const NOW = new Date("2026-10-15T12:00:00.000Z");

const SAMPLE_DEADLINES: DeadlineDTO[] = [
	{
		id: "d1",
		courseId: "c1",
		courseCode: "ORGO 201",
		title: "Later Exam",
		type: "exam",
		dueAt: "2026-10-20T12:00:00.000Z",
		weightPct: 30,
		status: "upcoming",
		completedAt: null,
	},
	{
		id: "d2",
		courseId: "c1",
		courseCode: "ORGO 201",
		title: "Past Due Lab",
		type: "lab",
		dueAt: "2026-10-14T12:00:00.000Z",
		weightPct: 10,
		status: "upcoming",
		completedAt: null,
	},
	{
		id: "d3",
		courseId: "c2",
		courseCode: "CS 101",
		title: "Old Quiz",
		type: "quiz",
		dueAt: "2026-10-01T12:00:00.000Z",
		weightPct: 5.5,
		status: "survived",
		completedAt: "2026-10-02T09:00:00.000Z",
	},
	{
		id: "d4",
		courseId: "c1",
		courseCode: "ORGO 201",
		title: "Recent Project",
		type: "project",
		dueAt: "2026-10-10T12:00:00.000Z",
		weightPct: 14.5,
		status: "survived",
		completedAt: "2026-10-11T15:00:00.000Z",
	},
];

describe("duepod-view helpers", () => {
	it("partitions Wall of Shame by urgency with overdue flags and Hall of Fame with stats", () => {
		const result = partitionDeadlines(SAMPLE_DEADLINES, "all", NOW);

		expect(result.shame.map((d) => [d.id, d.isOverdue])).toEqual([
			["d2", true],
			["d1", false],
		]);
		expect(result.overdueCount).toBe(1);
		expect(result.fame.map((d) => d.id)).toEqual(["d4", "d3"]);
		expect(result.fameStats).toEqual({
			survivedCount: 2,
			weightConquered: 20,
		});
	});

	it("filters both Wall of Shame and Hall of Fame by courseId", () => {
		const filtered = partitionDeadlines(SAMPLE_DEADLINES, "c2", NOW);

		expect(filtered.shame).toEqual([]);
		expect(filtered.overdueCount).toBe(0);
		expect(filtered.fame.map((d) => d.id)).toEqual(["d3"]);
		expect(filtered.fameStats).toEqual({
			survivedCount: 1,
			weightConquered: 5.5,
		});
	});

	it("wraps selection index cleanly across boundaries and handles empty lists", () => {
		expect(wrapIndex(0, -1, 4)).toBe(3);
		expect(wrapIndex(3, 1, 4)).toBe(0);
		expect(wrapIndex(1, 5, 4)).toBe(2);
		expect(wrapIndex(0, 1, 0)).toBe(-1);
	});

	it("cycles views forward and backward", () => {
		expect(nextView("shame", 1)).toBe("fame");
		expect(nextView("syllabus", 1)).toBe("jukebox");
		expect(nextView("jukebox", 1)).toBe("shame");
		expect(nextView("shame", -1)).toBe("jukebox");
	});

	it("normalizes angle deltas across -PI/PI seam and computes discrete wheel steps", () => {
		const deltaForward = normalizeAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
		expect(deltaForward).toBeCloseTo(0.2, 5);

		const deltaBackward = normalizeAngleDelta(-Math.PI + 0.1, Math.PI - 0.1);
		expect(deltaBackward).toBeCloseTo(-0.2, 5);

		const stepRad = Math.PI / 6;
		const smallMove = computeWheelStep(0, 0.2, 0, stepRad);
		expect(smallMove.steps).toBe(0);

		const crossStep = computeWheelStep(
			0.2,
			0.6,
			smallMove.accumulator,
			stepRad,
		);
		expect(crossStep.steps).toBe(1);
		expect(crossStep.accumulator).toBeCloseTo(0.6 - stepRad, 5);
	});
});
