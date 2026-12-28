import type { DeadlineDTO } from "./validation";

export type CourseWeightState = "under" | "exact" | "over";

export interface CourseWeightSummary {
	survivedPct: number;
	upcomingPct: number;
	totalPct: number;
	remainingPct: number;
	state: CourseWeightState;
}

const EPSILON = 0.01;

function roundOneDecimal(value: number): number {
	return Math.round(value * 10) / 10;
}

export function computeCourseWeights(
	courseId: string,
	deadlines: Pick<DeadlineDTO, "courseId" | "weightPct" | "status">[],
): CourseWeightSummary {
	let survivedRaw = 0;
	let upcomingRaw = 0;

	for (const item of deadlines) {
		if (item.courseId !== courseId) continue;
		const weight = Number.isFinite(item.weightPct) ? item.weightPct : 0;
		if (item.status === "survived") {
			survivedRaw += weight;
		} else {
			upcomingRaw += weight;
		}
	}

	const survivedPct = roundOneDecimal(survivedRaw);
	const upcomingPct = roundOneDecimal(upcomingRaw);
	const totalPct = roundOneDecimal(survivedRaw + upcomingRaw);
	const state: CourseWeightState =
		totalPct > 100 + EPSILON
			? "over"
			: Math.abs(totalPct - 100) <= EPSILON
				? "exact"
				: "under";
	const remainingPct =
		state === "under" ? roundOneDecimal(Math.max(0, 100 - totalPct)) : 0;

	return { survivedPct, upcomingPct, totalPct, remainingPct, state };
}
