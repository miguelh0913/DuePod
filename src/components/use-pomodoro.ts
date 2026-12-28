"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	advanceCompletedPomodoro,
	computeRemainingSec,
	createDefaultPomodoroState,
	formatTimer,
	getModeDurationSec,
	getTodayKey,
	type PomodoroPresetKey,
	type PomodoroState,
	parsePomodoroState,
} from "@/lib/pomodoro";

const STORAGE_KEY = "duepod:pomodoro:v1";

function getOrCreateAudioContext(ref: {
	current: AudioContext | null;
}): AudioContext | null {
	try {
		const AudioCtx =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext?: typeof AudioContext })
				.webkitAudioContext;
		if (!AudioCtx) return null;
		if (!ref.current || ref.current.state === "closed") {
			ref.current = new AudioCtx();
		}
		if (ref.current.state === "suspended") {
			void ref.current.resume().catch(() => {});
		}
		return ref.current;
	} catch {
		return null;
	}
}

function playChime(ctx: AudioContext | null) {
	if (!ctx) return;
	try {
		if (ctx.state === "suspended") {
			void ctx.resume().catch(() => {});
		}
		const now = ctx.currentTime;
		const notes = [523.25, 659.25];
		notes.forEach((freq, i) => {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = "triangle";
			osc.frequency.value = freq;
			gain.gain.setValueAtTime(0.08, now + i * 0.16);
			gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.35);
			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(now + i * 0.16);
			osc.stop(now + i * 0.16 + 0.36);
		});
	} catch {
		// Audio unavailable or blocked by autoplay policy.
	}
}

export interface PomodoroController {
	state: PomodoroState;
	isRunning: boolean;
	formattedTime: string;
	toggleStartPause: () => void;
	resetTimer: () => void;
	togglePreset: () => void;
	toggleChime: () => void;
	skipMode: () => void;
}

export function usePomodoro(): PomodoroController {
	const [state, setState] = useState<PomodoroState>(() =>
		createDefaultPomodoroState(),
	);
	const [hydrated, setHydrated] = useState(false);
	const baseTitleRef = useRef<string>("");
	const stateRef = useRef<PomodoroState>(state);
	const audioCtxRef = useRef<AudioContext | null>(null);
	useEffect(() => {
		stateRef.current = state;
	}, [state]);

	useEffect(() => {
		baseTitleRef.current = document.title;
		try {
			const saved = window.localStorage.getItem(STORAGE_KEY);
			setState(parsePomodoroState(saved));
		} catch {
			// Storage unavailable.
		}
		setHydrated(true);
		return () => {
			void audioCtxRef.current?.close().catch(() => {});
		};
	}, []);

	useEffect(() => {
		if (!hydrated) return;
		try {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
		} catch {
			// Storage unavailable.
		}
	}, [hydrated, state]);

	const isRunning = state.endsAtMs !== null;

	useEffect(() => {
		if (!hydrated || state.endsAtMs === null) return;
		const endsAt = state.endsAtMs;
		const tick = () => {
			const now = Date.now();
			const remaining = computeRemainingSec(endsAt, now);
			if (remaining <= 0) {
				if (stateRef.current.endsAtMs !== endsAt) return;
				if (stateRef.current.chimeOn) {
					playChime(getOrCreateAudioContext(audioCtxRef));
				}
				setState((current) =>
					current.endsAtMs !== endsAt
						? current
						: advanceCompletedPomodoro(current, now),
				);
				return;
			}
			setState((current) =>
				current.remainingSec === remaining
					? current
					: { ...current, remainingSec: remaining },
			);
		};
		tick();
		const interval = window.setInterval(tick, 500);
		return () => window.clearInterval(interval);
	}, [hydrated, state.endsAtMs]);

	useEffect(() => {
		if (!hydrated) return;
		const baseTitle = baseTitleRef.current || "DuePod";
		document.title = isRunning
			? `${formatTimer(state.remainingSec)} · ${baseTitle}`
			: baseTitle;
	}, [hydrated, isRunning, state.remainingSec]);

	useEffect(() => {
		return () => {
			if (baseTitleRef.current) {
				document.title = baseTitleRef.current;
			}
		};
	}, []);

	const toggleStartPause = useCallback(() => {
		if (stateRef.current.endsAtMs === null && stateRef.current.chimeOn) {
			getOrCreateAudioContext(audioCtxRef);
		}
		setState((current) => {
			const now = Date.now();
			if (current.endsAtMs !== null) {
				return {
					...current,
					endsAtMs: null,
					remainingSec: Math.max(1, computeRemainingSec(current.endsAtMs, now)),
				};
			}
			const baseRemaining =
				current.remainingSec > 0
					? current.remainingSec
					: getModeDurationSec(current.preset, current.mode);
			return {
				...current,
				todayKey: getTodayKey(now),
				endsAtMs: now + baseRemaining * 1000,
				remainingSec: baseRemaining,
			};
		});
	}, []);

	const resetTimer = useCallback(() => {
		setState((current) => ({
			...current,
			endsAtMs: null,
			remainingSec: getModeDurationSec(current.preset, current.mode),
		}));
	}, []);

	const togglePreset = useCallback(() => {
		setState((current) => {
			const nextPreset: PomodoroPresetKey =
				current.preset === "25/5" ? "50/10" : "25/5";
			return {
				...current,
				preset: nextPreset,
				endsAtMs: null,
				remainingSec: getModeDurationSec(nextPreset, current.mode),
			};
		});
	}, []);

	const toggleChime = useCallback(() => {
		setState((current) => ({ ...current, chimeOn: !current.chimeOn }));
	}, []);

	const skipMode = useCallback(() => {
		setState((current) => {
			const nextMode = current.mode === "focus" ? "break" : "focus";
			return {
				...current,
				mode: nextMode,
				endsAtMs: null,
				remainingSec: getModeDurationSec(current.preset, nextMode),
			};
		});
	}, []);

	return {
		state,
		isRunning,
		formattedTime: formatTimer(state.remainingSec),
		toggleStartPause,
		resetTimer,
		togglePreset,
		toggleChime,
		skipMode,
	};
}
