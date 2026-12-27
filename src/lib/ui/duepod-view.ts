import type { DeadlineDTO } from "@/lib/deadlines/validation";

export const DUEPOD_VIEWS = [
	"shame",
	"fame",
	"courses",
	"syllabus",
	"jukebox",
] as const;
export type DuePodView = (typeof DUEPOD_VIEWS)[number];

export const ALL_COURSES_FILTER = "all" as const;

export interface ShameDeadlineItem extends DeadlineDTO {
	isOverdue: boolean;
}

export interface FameStats {
	survivedCount: number;
	weightConquered: number;
}

export interface PartitionedDeadlines {
	shame: ShameDeadlineItem[];
	fame: DeadlineDTO[];
	fameStats: FameStats;
	overdueCount: number;
}

export function partitionDeadlines(
	deadlines: readonly DeadlineDTO[],
	courseFilter: string = ALL_COURSES_FILTER,
	now: Date = new Date(),
): PartitionedDeadlines {
	const nowMs = now.getTime();
	const filtered =
		courseFilter === ALL_COURSES_FILTER
			? deadlines
			: deadlines.filter((deadline) => deadline.courseId === courseFilter);

	const shame: ShameDeadlineItem[] = [];
	const fame: DeadlineDTO[] = [];

	for (const deadline of filtered) {
		if (deadline.status === "upcoming") {
			const dueMs = new Date(deadline.dueAt).getTime();
			shame.push({
				...deadline,
				isOverdue: Number.isFinite(dueMs) && dueMs <= nowMs,
			});
		} else {
			fame.push(deadline);
		}
	}

	shame.sort(
		(a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
	);

	fame.sort((a, b) => {
		const aTime = new Date(a.completedAt ?? a.dueAt).getTime();
		const bTime = new Date(b.completedAt ?? b.dueAt).getTime();
		return bTime - aTime;
	});

	const weightSum = fame.reduce((sum, item) => sum + item.weightPct, 0);
	const weightConquered = Math.round(weightSum * 10) / 10;
	const overdueCount = shame.filter((item) => item.isOverdue).length;

	return {
		shame,
		fame,
		fameStats: {
			survivedCount: fame.length,
			weightConquered,
		},
		overdueCount,
	};
}

export function wrapIndex(
	currentIndex: number,
	delta: number,
	length: number,
): number {
	if (length <= 0) {
		return -1;
	}
	return (((currentIndex + delta) % length) + length) % length;
}

export function nextView(
	current: DuePodView,
	direction: 1 | -1 = 1,
): DuePodView {
	const index = DUEPOD_VIEWS.indexOf(current);
	const safeIndex = index === -1 ? 0 : index;
	const target = wrapIndex(safeIndex, direction, DUEPOD_VIEWS.length);
	return DUEPOD_VIEWS[target] ?? "shame";
}

export function normalizeAngleDelta(
	prevAngleRad: number,
	nextAngleRad: number,
): number {
	let delta = nextAngleRad - prevAngleRad;
	while (delta > Math.PI) {
		delta -= Math.PI * 2;
	}
	while (delta <= -Math.PI) {
		delta += Math.PI * 2;
	}
	return delta;
}

export const DEFAULT_WHEEL_STEP_RAD = Math.PI / 6;

export function computeWheelStep(
	prevAngleRad: number,
	nextAngleRad: number,
	accumulator: number,
	stepRad: number = DEFAULT_WHEEL_STEP_RAD,
): { steps: number; accumulator: number } {
	if (!Number.isFinite(stepRad) || stepRad <= 0) {
		return { steps: 0, accumulator: 0 };
	}

	const total = accumulator + normalizeAngleDelta(prevAngleRad, nextAngleRad);
	const steps = Math.trunc(total / stepRad);
	const remainder = total - steps * stepRad;
	return { steps, accumulator: remainder };
}

export function formatRelativeDue(iso: string, now: Date = new Date()): string {
	const targetMs = new Date(iso).getTime();
	if (!Number.isFinite(targetMs)) {
		return "unknown";
	}
	const diffMs = targetMs - now.getTime();
	const absMs = Math.abs(diffMs);
	const minutes = Math.round(absMs / 60_000);
	const hours = Math.round(absMs / 3_600_000);
	const days = Math.round(absMs / 86_400_000);

	if (diffMs <= 0) {
		if (minutes < 60) return `${Math.max(1, minutes)}m late`;
		if (hours < 48) return `${hours}h late`;
		return `${days}d late`;
	}

	if (minutes < 60) return `in ${Math.max(1, minutes)}m`;
	if (hours < 48) return `in ${hours}h`;
	return `in ${days}d`;
}

export function formatWeight(weightPct: number): string {
	const rounded = Math.round(weightPct * 10) / 10;
	return `${rounded}%`;
}
