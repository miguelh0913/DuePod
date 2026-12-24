"use client";

import { type PointerEvent, useRef } from "react";
import { computeWheelStep } from "@/lib/ui/duepod-view";

interface ClickWheelProps {
	onMenu: () => void;
	onPrev: () => void;
	onNext: () => void;
	onSelect: () => void;
	onSurviveOrSwitch: () => void;
	onStep: (delta: number) => void;
	bottomLabel: string;
	selectLabel: string;
	disabled?: boolean;
}

export function ClickWheel({
	onMenu,
	onPrev,
	onNext,
	onSelect,
	onSurviveOrSwitch,
	onStep,
	bottomLabel,
	selectLabel,
	disabled = false,
}: ClickWheelProps) {
	const ringRef = useRef<HTMLDivElement | null>(null);
	const dragStateRef = useRef<{
		pointerId: number;
		lastAngle: number;
		accumulator: number;
		moved: boolean;
	} | null>(null);
	const suppressClickRef = useRef(false);

	function guardButtonClick(action: () => void) {
		if (suppressClickRef.current) {
			suppressClickRef.current = false;
			return;
		}
		action();
	}

	function angleFromPointer(
		event: PointerEvent<HTMLDivElement>,
	): number | null {
		const el = ringRef.current;
		if (!el) return null;
		const rect = el.getBoundingClientRect();
		const cx = rect.left + rect.width / 2;
		const cy = rect.top + rect.height / 2;
		const dx = event.clientX - cx;
		const dy = event.clientY - cy;
		const radius = rect.width / 2;
		const dist = Math.hypot(dx, dy);
		// Only scrub on the ring band, not the center button.
		if (dist < radius * 0.36) {
			return null;
		}
		return Math.atan2(dy, dx);
	}

	function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
		if (disabled || event.button !== 0) return;
		const angle = angleFromPointer(event);
		if (angle === null) return;
		dragStateRef.current = {
			pointerId: event.pointerId,
			lastAngle: angle,
			accumulator: 0,
			moved: false,
		};
	}

	function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
		const state = dragStateRef.current;
		if (!state || state.pointerId !== event.pointerId || disabled) return;
		const angle = angleFromPointer(event);
		if (angle === null) return;
		const { steps, accumulator } = computeWheelStep(
			state.lastAngle,
			angle,
			state.accumulator,
		);
		state.lastAngle = angle;
		state.accumulator = accumulator;
		if (steps !== 0) {
			state.moved = true;
			suppressClickRef.current = true;
			onStep(steps);
		}
	}

	function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
		const state = dragStateRef.current;
		if (!state || state.pointerId !== event.pointerId) return;
		const didMove = state.moved;
		dragStateRef.current = null;
		if (didMove) {
			window.setTimeout(() => {
				suppressClickRef.current = false;
			}, 0);
		}
	}

	return (
		<div className="shrink-0 select-none flex flex-col items-center justify-center py-3 px-4 md:hidden">
			<div
				ref={ringRef}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={handlePointerEnd}
				onPointerCancel={handlePointerEnd}
				onPointerLeave={handlePointerEnd}
				className="duepod-wheel relative flex h-44 w-44 touch-none items-center justify-center rounded-full border-2"
			>
				<button
					type="button"
					onClick={() => guardButtonClick(onMenu)}
					aria-label="Cycle active view (Menu)"
					className="duepod-focus absolute top-2 left-1/2 -translate-x-1/2 rounded-full px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-[var(--dp-ink)] active:text-[var(--dp-accent)]"
				>
					MENU
				</button>

				<button
					type="button"
					onClick={() => guardButtonClick(onPrev)}
					aria-label="Previous item"
					className="duepod-focus absolute left-2 top-1/2 -translate-y-1/2 rounded-full px-2.5 py-2 font-mono text-sm font-bold text-[var(--dp-ink)] active:text-[var(--dp-accent)]"
				>
					&#9664;&#9664;
				</button>

				<button
					type="button"
					onClick={() => guardButtonClick(onNext)}
					aria-label="Next item"
					className="duepod-focus absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-2.5 py-2 font-mono text-sm font-bold text-[var(--dp-ink)] active:text-[var(--dp-accent)]"
				>
					&#9654;&#9654;
				</button>

				<button
					type="button"
					onClick={() => guardButtonClick(onSurviveOrSwitch)}
					aria-label={bottomLabel}
					className="duepod-focus absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-ink)] active:text-[var(--dp-accent)] whitespace-nowrap"
				>
					{bottomLabel}
				</button>

				<button
					type="button"
					disabled={disabled}
					onClick={() => guardButtonClick(onSelect)}
					aria-label={selectLabel}
					className="duepod-wheel-center duepod-focus flex h-16 w-16 items-center justify-center rounded-full border-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-accent)] active:scale-95 disabled:opacity-50"
				>
					OK
				</button>
			</div>
			<p className="mt-1.5 font-mono text-[9px] uppercase tracking-widest text-[var(--dp-muted)]">
				Drag ring to scroll &middot; Tap OK
			</p>
		</div>
	);
}
