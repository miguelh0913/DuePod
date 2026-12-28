"use client";

import { useEffect, useRef } from "react";
import {
	THEME_CATEGORY_LABELS,
	THEME_PRESETS,
	type ThemeCategory,
	type ThemeConfig,
	type ThemePresetMeta,
} from "@/lib/theme/presets";
import { DuePodLogoIcon } from "./retro-icons";

interface SkinLibraryModalProps {
	open: boolean;
	activePreset: ThemeConfig["preset"];
	saving: boolean;
	error: string | null;
	onSelect: (config: ThemeConfig) => Promise<void> | void;
	onClose: () => void;
}

const CATEGORIES = Object.keys(THEME_CATEGORY_LABELS) as ThemeCategory[];

function SkinPreviewCard({
	preset,
	active,
	disabled,
	onPick,
}: {
	preset: ThemePresetMeta;
	active: boolean;
	disabled: boolean;
	onPick: () => void;
}) {
	return (
		<button
			type="button"
			aria-disabled={disabled || undefined}
			aria-pressed={active}
			aria-label={`Apply ${preset.label} skin (${preset.vibe})`}
			onClick={onPick}
			className="win-raised duepod-skin-card duepod-focus flex flex-col gap-1.5 p-1.5 text-left transition"
		>
			<div
				aria-hidden="true"
				data-swatch={preset.id}
				className="duepod-swatch duepod-skin-preview relative h-14 w-full overflow-hidden rounded-[6px] border border-white/70"
			>
				<div className="absolute inset-x-1.5 top-1.5 flex h-2.5 items-center gap-0.5 rounded-[3px] bg-black/25 px-1 backdrop-blur-[2px]">
					<span className="h-1 w-1 rounded-full bg-white/85" />
					<span className="h-1 w-1 rounded-full bg-white/60" />
					<span className="ml-auto h-1 w-4 rounded-full bg-white/70" />
				</div>
				<div className="absolute inset-x-1.5 bottom-1.5 flex h-5 items-center justify-between rounded-[3px] border border-white/60 bg-white/45 px-1.5 backdrop-blur-[3px]">
					<span className="h-1.5 w-8 rounded-full bg-black/35" />
					<span className="h-2.5 w-2.5 rounded-full border border-white/90 bg-white/75" />
				</div>
			</div>

			<div className="min-w-0 px-0.5">
				<div className="flex items-center justify-between gap-1">
					<span className="truncate font-mono text-[10px] font-bold text-[var(--dp-ink)]">
						{preset.label}
					</span>
					<span className="shrink-0 font-mono text-[8px] font-bold uppercase text-[var(--dp-accent)]">
						{active ? "✓ ON" : preset.shortLabel}
					</span>
				</div>
				<p className="truncate font-mono text-[9px] text-[var(--dp-muted)]">
					{preset.vibe}
				</p>
			</div>
		</button>
	);
}

export function SkinLibraryModal({
	open,
	activePreset,
	saving,
	error,
	onSelect,
	onClose,
}: SkinLibraryModalProps) {
	const dialogRef = useRef<HTMLDivElement | null>(null);
	const closeButtonRef = useRef<HTMLButtonElement | null>(null);
	const onCloseRef = useRef(onClose);

	useEffect(() => {
		onCloseRef.current = onClose;
	}, [onClose]);

	useEffect(() => {
		if (!open) return;
		const previousFocus =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		closeButtonRef.current?.focus();

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				onCloseRef.current();
				return;
			}
			if (event.key !== "Tab" || !dialogRef.current) return;
			const focusables = Array.from(
				dialogRef.current.querySelectorAll<HTMLElement>(
					'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
				),
			);
			const first = focusables[0];
			const last = focusables[focusables.length - 1];
			if (!first || !last) return;
			if (!dialogRef.current.contains(document.activeElement)) {
				event.preventDefault();
				(event.shiftKey ? last : first).focus();
			} else if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			document.body.style.overflow = previousOverflow;
			if (previousFocus?.isConnected) {
				previousFocus.focus();
			}
		};
	}, [open]);

	if (!open) return null;

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
			<div
				aria-hidden="true"
				onClick={onClose}
				className="fixed inset-0 touch-none bg-slate-950/45 backdrop-blur-[3px]"
			/>
			<div
				ref={dialogRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby="skin-library-title"
				className="win-window relative z-10 flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden"
			>
				<div className="win-titlebar flex shrink-0 items-center justify-between gap-2 px-2.5 py-1.5">
					<div className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] font-bold">
						<DuePodLogoIcon className="h-3.5 w-3.5 shrink-0" />
						<span id="skin-library-title" className="truncate">
							Skin Library ({THEME_PRESETS.length} Themes)
						</span>
					</div>
					<button
						ref={closeButtonRef}
						type="button"
						onClick={onClose}
						aria-label="Close skin library"
						className="win-caption-btn win-caption-close duepod-focus flex h-6 w-6 items-center justify-center font-mono text-[11px] font-bold"
					>
						×
					</button>
				</div>

				<div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">
					<p className="font-mono text-[10px] text-[var(--dp-muted)]">
						Pick a Frutiger Aero, Metalheart chrome, or Prism Glass skin.
						Applies immediately and saves to your account.
					</p>

					{error ? (
						<p
							role="alert"
							className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2 py-1 font-mono text-[10px] text-[var(--dp-danger)]"
						>
							{error}
						</p>
					) : null}

					{CATEGORIES.map((category) => {
						const presets = THEME_PRESETS.filter(
							(preset) => preset.category === category,
						);
						return (
							<section key={category} className="space-y-1.5">
								<h2 className="myspace-banner px-1 pb-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-accent)]">
									★ {THEME_CATEGORY_LABELS[category]}
								</h2>
								<div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
									{presets.map((preset) => (
										<SkinPreviewCard
											key={preset.id}
											preset={preset}
											active={activePreset === preset.id}
											disabled={saving}
											onPick={() => {
												if (saving || activePreset === preset.id) return;
												void onSelect({ preset: preset.id });
											}}
										/>
									))}
								</div>
							</section>
						);
					})}
				</div>

				<div className="flex shrink-0 items-center justify-between border-t border-[var(--dp-chassis-edge)] bg-[var(--dp-glass-strong)] px-3 py-1.5">
					<span className="font-mono text-[10px] text-[var(--dp-muted)]">
						Active:{" "}
						<strong className="text-[var(--dp-ink)]">
							{THEME_PRESETS.find((p) => p.id === activePreset)?.label ??
								activePreset}
						</strong>
					</span>
					<button
						type="button"
						onClick={onClose}
						className="win-btn duepod-focus px-2.5 py-1 font-mono text-[10px] font-bold uppercase"
					>
						Done
					</button>
				</div>
			</div>
		</div>
	);
}
