"use client";

import { useEffect, useRef, useState } from "react";
import { getMoodEmojiMeta, MOOD_EMOJI_OPTIONS } from "@/lib/mood/emojis";

interface MoodEmojiPickerProps {
	moodEmoji: string | null | undefined;
	saving: boolean;
	error: string | null;
	onSelect: (emoji: string | null) => Promise<boolean>;
	compact?: boolean;
}

export function MoodEmojiPicker({
	moodEmoji,
	saving,
	error,
	onSelect,
	compact = false,
}: MoodEmojiPickerProps) {
	const [open, setOpen] = useState(false);
	const containerRef = useRef<HTMLDivElement | null>(null);
	const meta = getMoodEmojiMeta(moodEmoji);

	useEffect(() => {
		if (!open) return;

		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setOpen(false);
			}
		}

		function handlePointerDown(event: MouseEvent) {
			const el = containerRef.current;
			if (el && event.target instanceof Node && !el.contains(event.target)) {
				setOpen(false);
			}
		}

		window.addEventListener("keydown", handleKeyDown);
		window.addEventListener("mousedown", handlePointerDown);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
			window.removeEventListener("mousedown", handlePointerDown);
		};
	}, [open]);

	async function handlePick(nextEmoji: string | null) {
		const ok = await onSelect(nextEmoji);
		if (ok) {
			setOpen(false);
		}
	}

	return (
		<div ref={containerRef} className="relative inline-flex items-center">
			<button
				type="button"
				disabled={saving}
				aria-expanded={open}
				aria-haspopup="dialog"
				aria-label={
					meta
						? `Change mood emoji (current: ${meta.emoji} ${meta.label})`
						: "Set mood status emoji"
				}
				title={meta ? `Mood: ${meta.label}` : "Set mood status emoji"}
				onClick={() => setOpen((prev) => !prev)}
				className={`win-btn duepod-focus inline-flex shrink-0 items-center justify-center leading-none disabled:opacity-50 ${
					compact ? "h-6 min-w-6 px-1 text-sm" : "h-7 min-w-7 px-1.5 text-base"
				}`}
			>
				{meta ? (
					<span aria-hidden="true">{meta.emoji}</span>
				) : (
					<span className="font-mono text-[10px] font-bold text-[var(--dp-muted)]">
						+☺
					</span>
				)}
			</button>

			{open ? (
				<div
					role="dialog"
					aria-label="Choose mood status emoji"
					className={`win-window z-50 w-60 p-2 ${
						compact
							? "fixed left-2 right-2 top-16 mx-auto"
							: "absolute left-0 top-full mt-1"
					}`}
				>
					<div className="win-titlebar mb-2 flex items-center justify-between px-2 py-1">
						<span className="font-mono text-[10px] font-bold uppercase tracking-wider">
							★ Set Mood Status
						</span>
						<button
							type="button"
							aria-label="Close mood picker"
							onClick={() => setOpen(false)}
							className="win-caption-btn duepod-focus flex h-4 w-4 items-center justify-center font-mono text-[9px] font-bold"
						>
							×
						</button>
					</div>

					<div className="grid grid-cols-5 gap-1">
						{MOOD_EMOJI_OPTIONS.map((option) => {
							const isActive = moodEmoji === option.emoji;
							return (
								<button
									key={option.emoji}
									type="button"
									disabled={saving}
									aria-pressed={isActive}
									aria-label={`${option.emoji} ${option.label}`}
									title={option.label}
									onClick={() => void handlePick(option.emoji)}
									className="win-btn duepod-focus flex h-9 flex-col items-center justify-center text-base leading-none disabled:opacity-50"
								>
									<span aria-hidden="true">{option.emoji}</span>
								</button>
							);
						})}
					</div>

					<div className="mt-2 flex items-center justify-between border-t border-[var(--dp-chassis-edge)] pt-1.5 font-mono text-[10px]">
						<span className="truncate text-[var(--dp-muted)]">
							{meta ? `${meta.emoji} ${meta.label}` : "No mood set"}
						</span>
						{meta ? (
							<button
								type="button"
								disabled={saving}
								onClick={() => void handlePick(null)}
								className="win-btn duepod-focus px-1.5 py-0.5 text-[9px] font-bold uppercase disabled:opacity-50"
							>
								Clear
							</button>
						) : null}
					</div>

					{error ? (
						<p
							role="alert"
							className="mt-1.5 border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-1.5 py-1 font-mono text-[10px] text-[var(--dp-danger)]"
						>
							{error}
						</p>
					) : null}
				</div>
			) : null}
		</div>
	);
}
