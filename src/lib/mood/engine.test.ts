import { describe, expect, it } from "vitest";
import { computeMood } from "./engine";

const NOW = new Date("2026-10-15T12:00:00.000Z");

function hoursFromNow(hours: number): string {
	return new Date(NOW.getTime() + hours * 60 * 60 * 1000).toISOString();
}

describe("computeMood", () => {
	it("returns Chill at 0% when there are no deadlines", () => {
		expect(computeMood([], NOW)).toEqual({ mood: "Chill", stressPct: 0 });
	});

	it("ignores survived deadlines even when overdue and 100% weight", () => {
		expect(
			computeMood(
				[
					{
						dueAt: hoursFromNow(-48),
						weightPct: 100,
						status: "survived",
					},
				],
				NOW,
			),
		).toEqual({ mood: "Chill", stressPct: 0 });
	});

	it("uses the nearest upcoming deadline to compute stress deterministically", () => {
		const result = computeMood(
			[
				{
					dueAt: hoursFromNow(-12),
					weightPct: 100,
					status: "survived",
				},
				{
					dueAt: hoursFromNow(24),
					weightPct: 80,
					status: "upcoming",
				},
				{
					dueAt: hoursFromNow(336),
					weightPct: 10,
					status: "upcoming",
				},
			],
			NOW,
		);

		// urgency = 1 - 24/336 = 0.928571..., weightFactor = 0.25 + 0.75 * 0.8 = 0.85
		// round(0.928571... * 85) = 79
		expect(result).toEqual({ mood: "Full Panic!!", stressPct: 79 });
		expect(
			computeMood(
				[
					{
						dueAt: hoursFromNow(24),
						weightPct: 80,
						status: "upcoming",
					},
				],
				NOW,
			),
		).toEqual(result);
	});

	it("maps stress percentages to Chill, Sweating, and Full Panic!! thresholds", () => {
		// Far horizon (14 days): urgency = 0.1, weight = 0% -> round(2.5) = 3
		expect(
			computeMood(
				[{ dueAt: hoursFromNow(336), weightPct: 0, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Chill", stressPct: 3 });

		// 14+ days, 100% weight -> 10% Chill
		expect(
			computeMood(
				[{ dueAt: hoursFromNow(500), weightPct: 100, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Chill", stressPct: 10 });

		// 7 days (168h), 50% weight -> round(0.5 * 0.625 * 100) = 31% Chill
		expect(
			computeMood(
				[{ dueAt: hoursFromNow(168), weightPct: 50, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Chill", stressPct: 31 });

		// 3 days (72h), 30% weight -> round((264/336) * 47.5) = 37% Sweating
		expect(
			computeMood(
				[{ dueAt: hoursFromNow(72), weightPct: 30, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Sweating", stressPct: 37 });

		// 24h, 80% weight -> 79% Full Panic!!
		expect(
			computeMood(
				[{ dueAt: hoursFromNow(24), weightPct: 80, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Full Panic!!", stressPct: 79 });
	});

	it("boosts overdue items and caps stressPct at 100", () => {
		// Overdue with 0% weight -> 1 * 0.25 * 100 + 25 = 50% Sweating
		expect(
			computeMood(
				[{ dueAt: hoursFromNow(-1), weightPct: 0, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Sweating", stressPct: 50 });

		// Overdue with 100% weight -> 125 capped to 100% Full Panic!!
		expect(
			computeMood(
				[{ dueAt: hoursFromNow(-72), weightPct: 100, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Full Panic!!", stressPct: 100 });

		// Overdue at exact boundary (dueAt === now) with 70% weight -> 102.5 capped to 100
		expect(
			computeMood(
				[{ dueAt: hoursFromNow(0), weightPct: 70, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Full Panic!!", stressPct: 100 });
	});

	it("clamps out-of-range weights defensively to [0, 100]", () => {
		expect(
			computeMood(
				[{ dueAt: hoursFromNow(336), weightPct: -50, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Chill", stressPct: 3 });

		expect(
			computeMood(
				[{ dueAt: hoursFromNow(1), weightPct: 500, status: "upcoming" }],
				NOW,
			),
		).toEqual({ mood: "Full Panic!!", stressPct: 100 });
	});
});
