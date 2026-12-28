export type PomodoroMode = "focus" | "break";
export type PomodoroPresetKey = "25/5" | "50/10";

export interface PomodoroPreset {
	key: PomodoroPresetKey;
	focusSec: number;
	breakSec: number;
}

export const POMODORO_PRESETS: Record<PomodoroPresetKey, PomodoroPreset> = {
	"25/5": { key: "25/5", focusSec: 25 * 60, breakSec: 5 * 60 },
	"50/10": { key: "50/10", focusSec: 50 * 60, breakSec: 10 * 60 },
};

export interface PomodoroState {
	mode: PomodoroMode;
	preset: PomodoroPresetKey;
	endsAtMs: number | null;
	remainingSec: number;
	completedToday: number;
	todayKey: string;
	chimeOn: boolean;
}

export function getTodayKey(nowMs: number = Date.now()): string {
	const d = new Date(nowMs);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function getModeDurationSec(
	preset: PomodoroPresetKey,
	mode: PomodoroMode,
): number {
	const spec = POMODORO_PRESETS[preset];
	return mode === "focus" ? spec.focusSec : spec.breakSec;
}

export function createDefaultPomodoroState(
	nowMs: number = Date.now(),
): PomodoroState {
	return {
		mode: "focus",
		preset: "25/5",
		endsAtMs: null,
		remainingSec: POMODORO_PRESETS["25/5"].focusSec,
		completedToday: 0,
		todayKey: getTodayKey(nowMs),
		chimeOn: true,
	};
}

export function computeRemainingSec(endsAtMs: number, nowMs: number): number {
	return Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
}

export function formatTimer(totalSec: number): string {
	const clamped = Math.max(0, Math.floor(totalSec));
	const minutes = Math.floor(clamped / 60);
	const seconds = clamped % 60;
	return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function parsePomodoroState(
	raw: string | null,
	nowMs: number = Date.now(),
): PomodoroState {
	const fallback = createDefaultPomodoroState(nowMs);
	if (!raw) return fallback;
	try {
		const parsed = JSON.parse(raw) as Partial<PomodoroState>;
		if (!parsed || typeof parsed !== "object") return fallback;
		const preset: PomodoroPresetKey =
			parsed.preset === "50/10" ? "50/10" : "25/5";
		const mode: PomodoroMode = parsed.mode === "break" ? "break" : "focus";
		const maxDuration = getModeDurationSec(preset, mode);
		const todayKey = getTodayKey(nowMs);
		const completedToday =
			parsed.todayKey === todayKey &&
			typeof parsed.completedToday === "number" &&
			Number.isInteger(parsed.completedToday) &&
			parsed.completedToday >= 0 &&
			parsed.completedToday <= 99
				? parsed.completedToday
				: 0;
		const chimeOn = typeof parsed.chimeOn === "boolean" ? parsed.chimeOn : true;
		const hasExpiredEnd =
			typeof parsed.endsAtMs === "number" &&
			Number.isFinite(parsed.endsAtMs) &&
			parsed.endsAtMs <= nowMs;
		const endsAtMs =
			typeof parsed.endsAtMs === "number" &&
			Number.isFinite(parsed.endsAtMs) &&
			parsed.endsAtMs > nowMs
				? parsed.endsAtMs
				: null;
		const remainingSec = endsAtMs
			? Math.min(maxDuration, computeRemainingSec(endsAtMs, nowMs))
			: hasExpiredEnd
				? maxDuration
				: typeof parsed.remainingSec === "number" &&
						Number.isFinite(parsed.remainingSec) &&
						parsed.remainingSec > 0 &&
						parsed.remainingSec <= maxDuration
					? Math.floor(parsed.remainingSec)
					: maxDuration;
		return {
			mode,
			preset,
			endsAtMs,
			remainingSec,
			completedToday,
			todayKey,
			chimeOn,
		};
	} catch {
		return fallback;
	}
}

export function advanceCompletedPomodoro(
	state: PomodoroState,
	nowMs: number = Date.now(),
): PomodoroState {
	const todayKey = getTodayKey(nowMs);
	const completedCount = state.todayKey === todayKey ? state.completedToday : 0;
	const nextMode: PomodoroMode = state.mode === "focus" ? "break" : "focus";
	return {
		...state,
		mode: nextMode,
		endsAtMs: null,
		remainingSec: getModeDurationSec(state.preset, nextMode),
		completedToday:
			state.mode === "focus"
				? Math.min(99, completedCount + 1)
				: completedCount,
		todayKey,
	};
}
