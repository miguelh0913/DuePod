import { describe, expect, it } from "vitest";
import {
	advanceCompletedPomodoro,
	computeRemainingSec,
	createDefaultPomodoroState,
	formatTimer,
	getTodayKey,
	parsePomodoroState,
} from "./pomodoro";

describe("pomodoro helpers", () => {
	it("formats timers and computes remaining seconds from wall clock", () => {
		expect(formatTimer(1500)).toBe("25:00");
		expect(formatTimer(65)).toBe("01:05");
		expect(formatTimer(-3)).toBe("00:00");
		expect(computeRemainingSec(10_500, 8_000)).toBe(3);
		expect(computeRemainingSec(8_000, 10_000)).toBe(0);
	});

	it("parses corrupt or stale localStorage safely", () => {
		const now = new Date("2026-12-28T12:00:00.000Z").getTime();
		expect(parsePomodoroState("not-json", now)).toEqual(
			createDefaultPomodoroState(now),
		);
		const expired = parsePomodoroState(
			JSON.stringify({
				mode: "focus",
				preset: "50/10",
				endsAtMs: now - 1000,
				remainingSec: 120,
				completedToday: 3,
				todayKey: "2026-12-20",
				chimeOn: false,
			}),
			now,
		);
		expect(expired.preset).toBe("50/10");
		expect(expired.endsAtMs).toBeNull();
		expect(expired.remainingSec).toBe(50 * 60);
		expect(expired.completedToday).toBe(0);
		expect(expired.chimeOn).toBe(false);
		expect(expired.todayKey).toBe(getTodayKey(now));
	});

	it("advances focus -> break (incrementing completedToday) and break -> focus", () => {
		const now = new Date("2026-12-28T12:00:00.000Z").getTime();
		const initial = createDefaultPomodoroState(now);
		const onBreak = advanceCompletedPomodoro(initial, now);
		expect(onBreak.mode).toBe("break");
		expect(onBreak.remainingSec).toBe(300);
		expect(onBreak.completedToday).toBe(1);
		expect(onBreak.endsAtMs).toBeNull();

		const backToFocus = advanceCompletedPomodoro(onBreak, now);
		expect(backToFocus.mode).toBe("focus");
		expect(backToFocus.remainingSec).toBe(1500);
		expect(backToFocus.completedToday).toBe(1);
	});
});
