import type { DeadlineDTO } from "@/lib/deadlines/validation";

export type MoodLabel = "Chill" | "Sweating" | "Full Panic!!";

export interface MoodResult {
	mood: MoodLabel;
	stressPct: number;
}

export type MoodDeadlineInput = Pick<
	DeadlineDTO,
	"dueAt" | "weightPct" | "status"
>;

const HOUR_MS = 60 * 60 * 1000;
const MAX_HORIZON_HOURS = 336; // 14 days
const OVERDUE_STRESS_BOOST = 25;

export function computeMood(
	deadlines: readonly MoodDeadlineInput[],
	now: Date = new Date(),
): MoodResult {
	const upcoming = deadlines.filter(
		(deadline) => deadline.status === "upcoming",
	);
	const first = upcoming[0];
	if (!first) {
		return { mood: "Chill", stressPct: 0 };
	}

	let nearest = first;
	let nearestDueMs = new Date(first.dueAt).getTime();

	for (let i = 1; i < upcoming.length; i += 1) {
		const candidate = upcoming[i];
		if (!candidate) continue;
		const candidateDueMs = new Date(candidate.dueAt).getTime();
		if (candidateDueMs < nearestDueMs) {
			nearest = candidate;
			nearestDueMs = candidateDueMs;
		}
	}

	const hoursUntilDue = (nearestDueMs - now.getTime()) / HOUR_MS;
	const hasOverdue = hoursUntilDue <= 0;
	const urgency = hasOverdue
		? 1
		: Math.max(
				0.1,
				1 - Math.min(hoursUntilDue, MAX_HORIZON_HOURS) / MAX_HORIZON_HOURS,
			);
	const clampedWeight = Math.min(100, Math.max(0, nearest.weightPct));
	const weightFactor = 0.25 + 0.75 * (clampedWeight / 100);
	const overdueBoost = hasOverdue ? OVERDUE_STRESS_BOOST : 0;

	const rawStress = urgency * weightFactor * 100 + overdueBoost;
	const stressPct = Math.round(Math.min(100, Math.max(0, rawStress)));

	if (stressPct >= 70) {
		return { mood: "Full Panic!!", stressPct };
	}
	if (stressPct >= 35) {
		return { mood: "Sweating", stressPct };
	}
	return { mood: "Chill", stressPct };
}
