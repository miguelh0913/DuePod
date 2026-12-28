"use client";

import {
	type FormEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { AuthUserDTO } from "@/lib/auth/validation";
import { getMoodEmojiMeta } from "@/lib/mood/emojis";
import {
	QUICK_PICK_THEME_PRESETS,
	THEME_PRESETS,
	type ThemeConfig,
} from "@/lib/theme/presets";
import { type DuePodView, nextView, wrapIndex } from "@/lib/ui/duepod-view";
import { MobileNowPlayingBar, SidebarAudioDeck } from "./audio-deck";
import { CalendarFeedModal } from "./calendar-feed-modal";
import { ClickWheel } from "./click-wheel";
import { CoursesPanel } from "./courses-panel";
import { HallOfFameView } from "./hall-of-fame-view";
import { JukeboxView } from "./jukebox-view";
import { MoodEmojiPicker } from "./mood-emoji-picker";
import {
	AlertIcon,
	DiscIcon,
	DuePodLogoIcon,
	FloppyIcon,
	FolderIcon,
	PdfDocIcon,
	TrophyIcon,
} from "./retro-icons";
import { SkinLibraryModal } from "./skin-library-modal";
import { SyllabusUploader } from "./syllabus-uploader";
import { useAudioPlayer } from "./use-audio-player";
import { useDuePodData } from "./use-duepod-data";
import { usePomodoro } from "./use-pomodoro";
import { WallOfShameView } from "./wall-of-shame-view";

interface DeadlineTrackerProps {
	user: AuthUserDTO;
	themeConfig: ThemeConfig;
	savingTheme: boolean;
	themeError: string | null;
	savingHandle: boolean;
	handleError: string | null;
	onClearHandleError: () => void;
	savingMood: boolean;
	moodError: string | null;
	signingOut: boolean;
	authError: string | null;
	onHandleChange: (nextUsername: string) => Promise<boolean>;
	onMoodChange: (nextEmoji: string | null) => Promise<boolean>;
	onThemeChange: (next: ThemeConfig) => Promise<void>;
	onSignOut: () => Promise<void>;
	onUnauthenticated?: () => void;
}

const VIEW_META: Record<
	DuePodView,
	{ label: string; shortLabel: string; archiveName: string; icon: ReactNode }
> = {
	shame: {
		label: "Wall of Shame",
		shortLabel: "Shame",
		archiveName: "upcoming_trauma.rar",
		icon: <AlertIcon className="h-3.5 w-3.5 shrink-0" />,
	},
	fame: {
		label: "Hall of Fame",
		shortLabel: "Fame",
		archiveName: "survived_trophies.rar",
		icon: <TrophyIcon className="h-3.5 w-3.5 shrink-0" />,
	},
	courses: {
		label: "Courses",
		shortLabel: "Class",
		archiveName: "courses_dir",
		icon: <FolderIcon className="h-3.5 w-3.5 shrink-0" />,
	},
	syllabus: {
		label: "Syllabus PDF",
		shortLabel: "PDF",
		archiveName: "import_syllabus.pdf",
		icon: <PdfDocIcon className="h-3.5 w-3.5 shrink-0" />,
	},
	jukebox: {
		label: "Jukebox",
		shortLabel: "MP3",
		archiveName: "my_playlist.m3u",
		icon: <DiscIcon className="h-3.5 w-3.5 shrink-0" />,
	},
};

function isEditableTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) {
		return false;
	}
	const tag = target.tagName.toLowerCase();
	if (
		tag === "input" ||
		tag === "select" ||
		tag === "textarea" ||
		tag === "button" ||
		tag === "a"
	) {
		return true;
	}
	return target.isContentEditable;
}

export function DeadlineTracker({
	user,
	themeConfig,
	savingTheme,
	themeError,
	savingHandle,
	handleError,
	onClearHandleError,
	savingMood,
	moodError,
	signingOut,
	authError,
	onHandleChange,
	onMoodChange,
	onThemeChange,
	onSignOut,
	onUnauthenticated,
}: DeadlineTrackerProps) {
	const data = useDuePodData({ onUnauthenticated });
	const player = useAudioPlayer({ onUnauthenticated });
	const pomodoro = usePomodoro();
	const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
	const [editingHandle, setEditingHandle] = useState(false);
	const [handleDraft, setHandleDraft] = useState(user.username);
	const [showHelp, setShowHelp] = useState(false);
	const [showSkinLibrary, setShowSkinLibrary] = useState(false);
	const [showCalendarModal, setShowCalendarModal] = useState(false);
	const [flushingSignOut, setFlushingSignOut] = useState(false);
	const [editingDeadlineId, setEditingDeadlineId] = useState<string | null>(
		null,
	);
	const isLibraryThemeActive = !QUICK_PICK_THEME_PRESETS.some(
		(preset) => preset.id === themeConfig.preset,
	);
	const activeThemeMeta = THEME_PRESETS.find(
		(preset) => preset.id === themeConfig.preset,
	);
	const moodMeta = getMoodEmojiMeta(user.moodEmoji);

	const openHandleEditor = useCallback(() => {
		onClearHandleError();
		setHandleDraft(user.username);
		setEditingHandle(true);
	}, [onClearHandleError, user.username]);

	const cancelHandleEditor = useCallback(() => {
		onClearHandleError();
		setHandleDraft(user.username);
		setEditingHandle(false);
	}, [onClearHandleError, user.username]);

	const submitHandleEditor = useCallback(
		async (event: FormEvent<HTMLFormElement>) => {
			event.preventDefault();
			const ok = await onHandleChange(handleDraft);
			if (ok) {
				setEditingHandle(false);
			}
		},
		[handleDraft, onHandleChange],
	);

	const handleSignOutClick = useCallback(async () => {
		if (signingOut || flushingSignOut) return;
		setFlushingSignOut(true);
		try {
			const flushed = await data.flushPendingDelete({ skipReload: true });
			if (flushed) {
				await onSignOut();
			}
		} finally {
			setFlushingSignOut(false);
		}
	}, [data, flushingSignOut, onSignOut, signingOut]);

	const registerItemRef = useCallback(
		(id: string, element: HTMLElement | null) => {
			if (element) {
				itemRefs.current.set(id, element);
			} else {
				itemRefs.current.delete(id);
			}
		},
		[],
	);

	const stepSelection = useCallback(
		(delta: number) => {
			if (data.activeView !== "shame" && data.activeView !== "fame") {
				data.setActiveView((current) => nextView(current, delta >= 0 ? 1 : -1));
				return;
			}
			const list = data.activeList;
			if (list.length === 0) return;
			const currentIdx = list.findIndex(
				(item) => item.id === data.selectedDeadlineId,
			);
			const nextIdx = wrapIndex(
				currentIdx === -1 ? 0 : currentIdx,
				delta,
				list.length,
			);
			const nextItem = list[nextIdx];
			if (!nextItem) return;
			data.setSelectedDeadlineId(nextItem.id);
			itemRefs.current.get(nextItem.id)?.scrollIntoView({ block: "nearest" });
		},
		[data],
	);

	const handleSelectAction = useCallback(() => {
		if (data.activeView !== "shame" && data.activeView !== "fame") {
			data.setActiveView("shame");
			return;
		}
		const activeItem = data.activeList.find(
			(item) => item.id === data.selectedDeadlineId,
		);
		if (!activeItem) return;
		void data.toggleDeadlineStatus(activeItem);
	}, [data]);

	const handleBottomWheelAction = useCallback(() => {
		if (data.activeView === "shame") {
			data.setActiveView("fame");
		} else {
			data.setActiveView("shame");
		}
	}, [data]);

	useEffect(() => {
		if (data.activeView !== "shame" && editingDeadlineId !== null) {
			setEditingDeadlineId(null);
		}
	}, [data.activeView, editingDeadlineId]);

	useEffect(() => {
		function handleKeyDown(event: KeyboardEvent) {
			if (
				showSkinLibrary ||
				showCalendarModal ||
				(data.activeView === "shame" && editingDeadlineId !== null) ||
				event.metaKey ||
				event.ctrlKey ||
				event.altKey ||
				isEditableTarget(event.target)
			) {
				return;
			}
			if (event.key === "j" || event.key === "ArrowDown") {
				event.preventDefault();
				stepSelection(1);
			} else if (event.key === "k" || event.key === "ArrowUp") {
				event.preventDefault();
				stepSelection(-1);
			} else if (event.key === "e" && data.activeView === "shame") {
				if (
					data.selectedDeadlineId &&
					data.busyDeadlineId !== data.selectedDeadlineId
				) {
					event.preventDefault();
					setEditingDeadlineId(data.selectedDeadlineId);
				}
			} else if (event.key === "Enter") {
				if (
					event.target instanceof Element &&
					event.target.closest("button, a, [role='button']")
				) {
					return;
				}
				if (data.activeView === "shame" || data.activeView === "fame") {
					event.preventDefault();
					handleSelectAction();
				}
			}
		}

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [
		data.activeView,
		data.busyDeadlineId,
		data.selectedDeadlineId,
		editingDeadlineId,
		handleSelectAction,
		showCalendarModal,
		showSkinLibrary,
		stepSelection,
	]);

	const selectedItem = data.activeList.find(
		(item) => item.id === data.selectedDeadlineId,
	);
	const isDeadlineView =
		data.activeView === "shame" || data.activeView === "fame";
	const wheelSelectLabel =
		data.activeView === "shame"
			? selectedItem
				? `Mark ${selectedItem.title} survived`
				: "Select deadline"
			: data.activeView === "fame"
				? selectedItem
					? `Restore ${selectedItem.title} to upcoming`
					: "Select survived deadline"
				: "Switch to Wall of Shame";
	const wheelBottomLabel = data.activeView === "shame" ? "FAME" : "SHAME";

	const viewCounts: Record<DuePodView, number> = {
		shame: data.totalUpcomingCount,
		fame: data.totalSurvivedCount,
		courses: data.courses.length,
		syllabus: 0,
		jukebox: player.tracks.length,
	};

	const activeMeta = VIEW_META[data.activeView];

	return (
		<div className="duepod-safe-shell mx-auto flex h-dvh w-full max-w-6xl flex-col overflow-hidden md:h-auto md:min-h-dvh md:overflow-visible">
			{/* Single persistent audio element across all views */}
			{/* biome-ignore lint/a11y/useMediaCaption: User-uploaded personal MP3 audio tracks do not carry caption files. */}
			<audio
				ref={player.audioRef}
				preload="metadata"
				onTimeUpdate={(event) =>
					player.setCurrentTime(event.currentTarget.currentTime)
				}
				onLoadedMetadata={(event) =>
					player.setDuration(event.currentTarget.duration || 0)
				}
				onDurationChange={(event) =>
					player.setDuration(event.currentTarget.duration || 0)
				}
				onPlay={() => player.setIsPlaying(true)}
				onPause={() => player.setIsPlaying(false)}
				onEnded={player.handleTrackEnded}
				onError={() => {
					player.setIsPlaying(false);
					player.setPlaybackError(
						"Could not play this audio file. Try re-uploading as a standard MP3.",
					);
				}}
			/>

			<h1 className="sr-only">DuePod</h1>

			{/* Main WinRAR Application Window */}
			<div
				className="win-window flex min-h-0 flex-1 flex-col"
				inert={showSkinLibrary || showCalendarModal || undefined}
			>
				{/* Title Bar */}
				<div className="win-titlebar flex shrink-0 items-center justify-between gap-2 px-2 py-1">
					<div className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] font-bold">
						<DuePodLogoIcon className="h-3.5 w-3.5 shrink-0" />
						<span className="truncate">
							DuePod v1.1 — [{activeMeta.archiveName}]
						</span>
					</div>
					<div className="flex shrink-0 items-center gap-0.5">
						<button
							type="button"
							aria-label="Keyboard shortcuts help"
							title="Shortcuts & Help"
							onClick={() => setShowHelp((prev) => !prev)}
							className="win-caption-btn duepod-focus flex h-4 w-4 items-center justify-center font-mono text-[9px] font-bold"
						>
							?
						</button>
						<span
							aria-hidden="true"
							className="win-caption-btn hidden h-4 w-4 items-center justify-center font-mono text-[9px] font-bold sm:flex"
						>
							_
						</span>
						<span
							aria-hidden="true"
							className="win-caption-btn hidden h-4 w-4 items-center justify-center font-mono text-[9px] font-bold sm:flex"
						>
							□
						</span>
						<span
							aria-hidden="true"
							className="win-caption-btn win-caption-close flex h-4 w-5 items-center justify-center font-mono text-[9px] font-bold"
						>
							×
						</span>
					</div>
				</div>

				{/* Desktop WinRAR Menu Bar */}
				<div className="hidden shrink-0 items-center justify-between gap-2 border-b border-[var(--dp-chassis-edge)] bg-[var(--dp-glass-strong)] px-2.5 py-0.5 font-mono text-[11px] md:flex">
					<div className="flex items-center gap-1">
						<button
							type="button"
							onClick={() => data.setActiveView("shame")}
							className="duepod-focus px-2 py-0.5 hover:bg-[var(--dp-sel-bg)] hover:text-[var(--dp-sel-ink)]"
						>
							File
						</button>
						<button
							type="button"
							onClick={() => data.setActiveView("fame")}
							className="duepod-focus px-2 py-0.5 hover:bg-[var(--dp-sel-bg)] hover:text-[var(--dp-sel-ink)]"
						>
							View
						</button>
						<button
							type="button"
							onClick={() => data.setActiveView("jukebox")}
							className="duepod-focus px-2 py-0.5 hover:bg-[var(--dp-sel-bg)] hover:text-[var(--dp-sel-ink)]"
						>
							Music
						</button>
						<button
							type="button"
							onClick={() => setShowCalendarModal(true)}
							className="duepod-focus px-2 py-0.5 hover:bg-[var(--dp-sel-bg)] hover:text-[var(--dp-sel-ink)]"
						>
							Export
						</button>
						<button
							type="button"
							onClick={() => setShowHelp((prev) => !prev)}
							className="duepod-focus px-2 py-0.5 hover:bg-[var(--dp-sel-bg)] hover:text-[var(--dp-sel-ink)]"
						>
							Help
						</button>
					</div>
					<span className="text-[10px] text-[var(--dp-muted)]">
						C:\Users\{user.username}\DuePod\
					</span>
				</div>

				{/* Desktop WinRAR Chunky Toolbar */}
				<div className="hidden shrink-0 items-center justify-between gap-2 border-b border-[var(--dp-chassis-edge)] bg-[var(--dp-glass)] px-2.5 py-1.5 md:flex">
					<div className="flex items-center gap-1">
						{(Object.keys(VIEW_META) as DuePodView[]).map((viewKey) => {
							const active = data.activeView === viewKey;
							return (
								<button
									key={viewKey}
									type="button"
									onClick={() => data.setActiveView(viewKey)}
									className={`win-btn duepod-focus flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
										active ? "ring-1 ring-[var(--dp-accent)]" : ""
									}`}
									aria-pressed={active}
								>
									{VIEW_META[viewKey].icon}
									<span>{VIEW_META[viewKey].shortLabel}</span>
								</button>
							);
						})}
						<button
							type="button"
							onClick={() => setShowCalendarModal(true)}
							className="win-btn duepod-focus flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-bold uppercase"
						>
							<FloppyIcon className="h-3.5 w-3.5 shrink-0" />
							<span>.ICS</span>
						</button>
					</div>

					{/* Quick address bar readout */}
					<div className="win-sunken flex min-w-0 max-w-xs flex-1 items-center gap-1.5 px-2 py-0.5 font-mono text-[10px] text-[var(--dp-muted)]">
						<span className="font-bold text-[var(--dp-accent)]">DIR:</span>
						<span className="truncate text-[var(--dp-ink)]">
							/{data.activeView}/{activeMeta.archiveName}
						</span>
					</div>
				</div>

				{/* Optional Help Popover Banner */}
				{showHelp ? (
					<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dp-accent)] bg-[var(--dp-accent-soft)] px-3 py-1.5 font-mono text-[11px] text-[var(--dp-ink)]">
						<span>
							<strong>Keys:</strong> <kbd className="font-bold">j</kbd>/
							<kbd className="font-bold">↓</kbd> down &middot;{" "}
							<kbd className="font-bold">k</kbd>/
							<kbd className="font-bold">↑</kbd> up &middot;{" "}
							<kbd className="font-bold">e</kbd> edit &middot;{" "}
							<kbd className="font-bold">Enter</kbd> toggle survived &middot;
							Click emoji next to handle for mood status
						</span>
						<button
							type="button"
							onClick={() => setShowHelp(false)}
							className="win-btn duepod-focus px-2 py-0.5 text-[10px] font-bold uppercase"
						>
							Close
						</button>
					</div>
				) : null}

				{/* Window Body */}
				<div className="flex min-h-0 flex-1 flex-col gap-2 p-2 md:grid md:grid-cols-[268px_minmax(0,1fr)] md:gap-2 md:p-2">
					{/* Desktop MySpace × WinRAR Sidebar */}
					<aside className="hidden md:flex md:flex-col md:justify-between md:gap-2">
						<div className="space-y-2">
							{/* MySpace Profile Box */}
							<section
								aria-label="Profile"
								className="win-raised p-2 space-y-1.5"
							>
								<div className="myspace-banner flex items-center justify-between px-1 pb-1">
									<span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-accent)]">
										★ Profile ★
									</span>
									<span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase text-[var(--dp-online)]">
										<span className="duepod-online-dot inline-block h-1.5 w-1.5 rounded-full" />
										Online Now
									</span>
								</div>

								<div className="flex items-start gap-2">
									<div className="win-sunken flex h-12 w-12 shrink-0 items-center justify-center bg-[var(--dp-lcd-bg)]">
										<DuePodLogoIcon className="h-7 w-7" />
									</div>
									<div className="min-w-0 flex-1">
										{editingHandle ? (
											<form
												onSubmit={(event) => void submitHandleEditor(event)}
												className="space-y-1.5"
											>
												<input
													type="text"
													aria-label="Handle"
													value={handleDraft}
													onChange={(event) =>
														setHandleDraft(event.target.value)
													}
													minLength={3}
													maxLength={24}
													disabled={savingHandle}
													placeholder="xX_name_Xx"
													autoComplete="username"
													className="duepod-input duepod-focus w-full px-1.5 py-1 font-mono text-xs"
												/>
												{handleError ? (
													<p
														role="alert"
														className="font-mono text-[10px] text-[var(--dp-danger)]"
													>
														{handleError}
													</p>
												) : null}
												<div className="flex gap-1">
													<button
														type="submit"
														disabled={savingHandle}
														className="win-btn-accent duepod-focus flex-1 px-2 py-0.5 font-mono text-[10px] font-bold uppercase disabled:opacity-50"
													>
														{savingHandle ? "Saving..." : "Save"}
													</button>
													<button
														type="button"
														disabled={savingHandle}
														onClick={cancelHandleEditor}
														className="win-btn duepod-focus px-2 py-0.5 font-mono text-[10px] uppercase disabled:opacity-50"
													>
														Cancel
													</button>
												</div>
											</form>
										) : (
											<>
												<div className="flex items-center gap-1.5">
													<p className="min-w-0 truncate font-mono text-xs font-extrabold text-[var(--dp-ink)]">
														{user.username}
													</p>
													<MoodEmojiPicker
														moodEmoji={user.moodEmoji}
														saving={savingMood}
														error={moodError}
														onSelect={onMoodChange}
													/>
												</div>
												<p className="mt-0.5 truncate font-mono text-[10px] text-[var(--dp-muted)]">
													{user.email}
												</p>
												<div className="mt-1 flex items-center justify-between gap-1">
													<span className="truncate font-mono text-[10px] text-[var(--dp-accent-2)]">
														Mood:{" "}
														{moodMeta ? (
															<strong className="text-[var(--dp-ink)]">
																{moodMeta.emoji} {moodMeta.label}
															</strong>
														) : (
															<span className="text-[var(--dp-muted)]">
																unset
															</span>
														)}
													</span>
													<button
														type="button"
														aria-label="Edit handle"
														onClick={openHandleEditor}
														className="win-btn duepod-focus shrink-0 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase"
													>
														Edit
													</button>
												</div>
											</>
										)}
									</div>
								</div>

								{/* Stress Meter */}
								<div className="win-sunken p-2 space-y-1">
									<div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider">
										<span className="text-[var(--dp-muted)]">Stress</span>
										<span
											className={
												data.mood === "Full Panic!!"
													? "font-bold text-[var(--dp-danger)]"
													: data.mood === "Sweating"
														? "font-bold text-[var(--dp-warn)]"
														: "font-bold text-[var(--dp-ok)]"
											}
										>
											{data.mood} ({data.stressPct}%)
										</span>
									</div>
									<progress
										className="duepod-battery"
										data-mood={data.mood}
										max={100}
										value={data.stressPct}
										aria-label={`Sidebar stress level ${data.stressPct} percent`}
									/>
								</div>
							</section>

							{/* Archive Folder Navigation */}
							<nav
								aria-label="DuePod views"
								className="win-raised p-1.5 space-y-0.5"
							>
								<p className="myspace-banner mb-1 px-1 pb-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-accent-2)]">
									★ Archives
								</p>
								{(Object.keys(VIEW_META) as DuePodView[]).map((viewKey) => {
									const active = data.activeView === viewKey;
									const count = viewCounts[viewKey];
									return (
										<button
											key={viewKey}
											type="button"
											aria-current={active ? "page" : undefined}
											onClick={() => data.setActiveView(viewKey)}
											className={`duepod-focus flex w-full items-center justify-between gap-2 rounded-[5px] px-2 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
												active
													? "duepod-archive-row-selected"
													: "border border-transparent text-[var(--dp-ink)] hover:bg-[var(--dp-row-hover)]"
											}`}
										>
											<span className="flex min-w-0 items-center gap-1.5">
												{VIEW_META[viewKey].icon}
												<span className="truncate">
													{VIEW_META[viewKey].label}
												</span>
											</span>
											{viewKey !== "syllabus" ? (
												<span
													className={`rounded-full px-1.5 py-0.5 text-[9px] tabular-nums ${
														active
															? "bg-black/25 text-[var(--dp-sel-ink)]"
															: "bg-[var(--dp-accent-soft)] text-[var(--dp-accent)]"
													}`}
												>
													{count}
												</span>
											) : null}
										</button>
									);
								})}
							</nav>

							{/* Embedded MySpace/Winamp Mini MP3 Player */}
							<SidebarAudioDeck
								player={player}
								pomodoro={pomodoro}
								onOpenJukebox={() => data.setActiveView("jukebox")}
							/>
						</div>

						{/* Skin Presets + Export + Logout */}
						<div className="win-raised p-2 space-y-1.5">
							<div className="flex items-center justify-between gap-1">
								<p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-muted)]">
									Skin Preset
								</p>
								{isLibraryThemeActive && activeThemeMeta ? (
									<span className="truncate font-mono text-[9px] font-bold text-[var(--dp-accent)]">
										{activeThemeMeta.label}
									</span>
								) : null}
							</div>
							<div className="grid grid-cols-5 gap-1">
								{QUICK_PICK_THEME_PRESETS.map((preset) => {
									const isActive = themeConfig.preset === preset.id;
									return (
										<button
											key={preset.id}
											type="button"
											disabled={savingTheme}
											aria-pressed={isActive}
											aria-label={`Use ${preset.label} theme`}
											onClick={() => {
												if (isActive) return;
												void onThemeChange({
													preset: preset.id,
												});
											}}
											className="win-btn duepod-focus flex flex-col items-center gap-1 px-0.5 py-1 font-mono text-[8px] font-bold uppercase disabled:opacity-50"
										>
											<span
												aria-hidden="true"
												data-swatch={preset.id}
												className="duepod-swatch h-2.5 w-full rounded-[3px] border border-white/70"
											/>
											<span>{preset.shortLabel}</span>
										</button>
									);
								})}
								<button
									type="button"
									aria-haspopup="dialog"
									aria-expanded={showSkinLibrary}
									aria-label="Open more skins library"
									data-active={isLibraryThemeActive || undefined}
									onClick={() => setShowSkinLibrary(true)}
									className="win-btn duepod-focus flex flex-col items-center gap-1 px-0.5 py-1 font-mono text-[8px] font-bold uppercase"
								>
									<span
										aria-hidden="true"
										data-swatch={
											isLibraryThemeActive ? themeConfig.preset : "metalheart"
										}
										className="duepod-swatch h-2.5 w-full rounded-[3px] border border-white/70"
									/>
									<span>MORE</span>
								</button>
							</div>
							{themeError && !showSkinLibrary ? (
								<p
									role="alert"
									className="font-mono text-[10px] text-[var(--dp-danger)]"
								>
									{themeError}
								</p>
							) : null}
							{authError ? (
								<p
									role="alert"
									className="font-mono text-[10px] text-[var(--dp-danger)]"
								>
									{authError}
								</p>
							) : null}
							<div className="grid grid-cols-2 gap-1 pt-1 border-t border-[var(--dp-chassis-edge)]">
								<button
									type="button"
									onClick={() => setShowCalendarModal(true)}
									className="win-btn duepod-focus flex items-center justify-center px-2 py-1 font-mono text-[10px] font-bold uppercase"
								>
									Export .ics
								</button>
								<button
									type="button"
									disabled={signingOut || flushingSignOut}
									onClick={() => void handleSignOutClick()}
									className="win-btn duepod-focus px-2 py-1 font-mono text-[10px] uppercase disabled:opacity-50"
								>
									{signingOut ? "..." : "Sign out"}
								</button>
							</div>
						</div>
					</aside>

					{/* Mobile Compact Top Profile & Tabs Header */}
					<header className="shrink-0 space-y-1.5 md:hidden">
						<div className="flex items-center justify-between gap-1.5 px-0.5">
							<div className="flex min-w-0 items-center gap-1">
								<span className="duepod-online-dot inline-block h-2 w-2 shrink-0 rounded-full" />
								<button
									type="button"
									aria-label="Edit handle"
									onClick={() =>
										editingHandle ? cancelHandleEditor() : openHandleEditor()
									}
									className="duepod-focus min-w-0 truncate px-0.5 py-0.5 text-left font-mono text-[11px] font-bold text-[var(--dp-ink)] underline decoration-dotted underline-offset-2"
								>
									{user.username}
								</button>
								<MoodEmojiPicker
									moodEmoji={user.moodEmoji}
									saving={savingMood}
									error={moodError}
									onSelect={onMoodChange}
									compact
								/>
							</div>

							<div className="flex shrink-0 items-center gap-1">
								<div className="flex items-center gap-0.5">
									{QUICK_PICK_THEME_PRESETS.map((preset) => (
										<button
											key={preset.id}
											type="button"
											disabled={savingTheme}
											aria-pressed={themeConfig.preset === preset.id}
											aria-label={`Switch to ${preset.label} theme`}
											onClick={() => {
												if (themeConfig.preset === preset.id) return;
												void onThemeChange({
													preset: preset.id,
												});
											}}
											className={`duepod-focus h-5 w-5 rounded-[4px] border p-0.5 ${
												themeConfig.preset === preset.id
													? "border-[var(--dp-accent)] ring-1 ring-[var(--dp-accent)]"
													: "border-[var(--dp-chassis-edge)] opacity-80"
											}`}
										>
											<span
												aria-hidden="true"
												data-swatch={preset.id}
												className="duepod-swatch block h-full w-full rounded-[2px]"
											/>
										</button>
									))}
									<button
										type="button"
										aria-haspopup="dialog"
										aria-expanded={showSkinLibrary}
										aria-label="Open more skins library"
										data-active={isLibraryThemeActive || undefined}
										onClick={() => setShowSkinLibrary(true)}
										className="win-btn duepod-focus h-6 px-1.5 font-mono text-[8px] font-bold uppercase"
									>
										More
									</button>
								</div>
								<button
									type="button"
									aria-label="Export calendar or manage live feed"
									onClick={() => setShowCalendarModal(true)}
									className="win-btn duepod-focus px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase whitespace-nowrap"
								>
									.ICS
								</button>
								<button
									type="button"
									disabled={signingOut || flushingSignOut}
									onClick={() => void handleSignOutClick()}
									className="win-btn duepod-focus px-1.5 py-0.5 font-mono text-[9px] uppercase"
								>
									Out
								</button>
							</div>
						</div>

						{editingHandle ? (
							<form
								onSubmit={(event) => void submitHandleEditor(event)}
								className="space-y-1 px-0.5"
							>
								<div className="flex items-center gap-1">
									<input
										type="text"
										aria-label="Handle"
										value={handleDraft}
										onChange={(event) => setHandleDraft(event.target.value)}
										minLength={3}
										maxLength={24}
										disabled={savingHandle}
										placeholder="xX_name_Xx"
										autoComplete="username"
										className="duepod-input duepod-focus min-w-0 flex-1 px-2 py-1 font-mono text-[11px]"
									/>
									<button
										type="submit"
										disabled={savingHandle}
										className="win-btn-accent duepod-focus shrink-0 px-2 py-1 font-mono text-[10px] font-bold uppercase disabled:opacity-50"
									>
										Save
									</button>
									<button
										type="button"
										disabled={savingHandle}
										onClick={cancelHandleEditor}
										className="win-btn duepod-focus shrink-0 px-2 py-1 font-mono text-[10px] uppercase disabled:opacity-50"
									>
										Cancel
									</button>
								</div>
								{handleError ? (
									<p
										role="alert"
										className="font-mono text-[10px] text-[var(--dp-danger)]"
									>
										{handleError}
									</p>
								) : null}
							</form>
						) : null}

						<nav aria-label="Mobile views" className="grid grid-cols-5 gap-1">
							{(Object.keys(VIEW_META) as DuePodView[]).map((viewKey) => {
								const active = data.activeView === viewKey;
								return (
									<button
										key={viewKey}
										type="button"
										aria-current={active ? "page" : undefined}
										onClick={() => data.setActiveView(viewKey)}
										className="win-btn duepod-focus py-1 font-mono text-[9px] font-bold uppercase tracking-wider"
									>
										{VIEW_META[viewKey].shortLabel}
									</button>
								);
							})}
						</nav>
					</header>

					{/* Main Recessed LCD Archive Viewport */}
					<main className="duepod-lcd flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 sm:p-3 md:min-h-[600px] md:overflow-visible md:p-4">
						<div className="relative z-20 space-y-3">
							{authError ? (
								<p
									role="alert"
									className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2.5 py-1.5 font-mono text-xs text-[var(--dp-danger)] md:hidden"
								>
									{authError}
								</p>
							) : null}
							{themeError && !showSkinLibrary ? (
								<p
									role="alert"
									className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2.5 py-1.5 font-mono text-xs text-[var(--dp-danger)] md:hidden"
								>
									{themeError}
								</p>
							) : null}
							{data.error ? (
								<p
									role="alert"
									className="border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-2.5 py-1.5 font-mono text-xs text-[var(--dp-danger)]"
								>
									{data.error}
								</p>
							) : null}
							{data.notice ? (
								<output className="block border border-[var(--dp-ok)] bg-[var(--dp-ok-soft)] px-2.5 py-1.5 font-mono text-xs text-[var(--dp-ok)]">
									{data.notice}
								</output>
							) : null}

							{data.activeView === "shame" ? (
								<WallOfShameView
									items={data.partitioned.shame}
									courses={data.courses}
									courseFilter={data.courseFilter}
									onCourseFilterChange={data.setCourseFilter}
									overdueCount={data.partitioned.overdueCount}
									mood={data.mood}
									stressPct={data.stressPct}
									loading={data.loadingDeadlines}
									submitting={data.submittingDeadline}
									busyDeadlineId={data.busyDeadlineId}
									selectedDeadlineId={data.selectedDeadlineId}
									editingDeadlineId={editingDeadlineId}
									onEditingDeadlineChange={setEditingDeadlineId}
									onSelectDeadline={data.setSelectedDeadlineId}
									onCreateDeadline={data.createDeadline}
									onUpdateDeadline={data.updateDeadline}
									onToggleStatus={data.toggleDeadlineStatus}
									onDeleteDeadline={data.deleteDeadline}
									registerItemRef={registerItemRef}
								/>
							) : null}

							{data.activeView === "fame" ? (
								<HallOfFameView
									items={data.partitioned.fame}
									stats={data.partitioned.fameStats}
									courses={data.courses}
									courseFilter={data.courseFilter}
									onCourseFilterChange={data.setCourseFilter}
									loading={data.loadingDeadlines}
									busyDeadlineId={data.busyDeadlineId}
									selectedDeadlineId={data.selectedDeadlineId}
									onSelectDeadline={data.setSelectedDeadlineId}
									onToggleStatus={data.toggleDeadlineStatus}
									onDeleteDeadline={data.deleteDeadline}
									registerItemRef={registerItemRef}
								/>
							) : null}

							{data.activeView === "courses" ? (
								<CoursesPanel
									courses={data.courses}
									deadlines={data.deadlines}
									loading={data.loadingCourses}
									creating={data.creatingCourse}
									busyCourseId={data.busyCourseId}
									onCreateCourse={data.createCourse}
									onUpdateCourse={data.updateCourse}
									onDeleteCourse={data.deleteCourse}
								/>
							) : null}

							{data.activeView === "syllabus" ? (
								<SyllabusUploader
									courses={data.courses}
									onBatchCreated={() => {
										void data.loadDeadlines();
										data.setActiveView("shame");
									}}
									onUnauthenticated={onUnauthenticated}
								/>
							) : null}

							{data.activeView === "jukebox" ? (
								<JukeboxView player={player} />
							) : null}
						</div>
					</main>

					{/* Mobile Docked Now Playing Bar */}
					<MobileNowPlayingBar
						player={player}
						pomodoro={pomodoro}
						onOpenJukebox={() => data.setActiveView("jukebox")}
					/>

					{/* Mobile Tactile Click-Wheel */}
					<ClickWheel
						onMenu={() => data.setActiveView((current) => nextView(current, 1))}
						onPrev={() => stepSelection(-1)}
						onNext={() => stepSelection(1)}
						onSelect={handleSelectAction}
						onSurviveOrSwitch={handleBottomWheelAction}
						onStep={stepSelection}
						bottomLabel={wheelBottomLabel}
						selectLabel={wheelSelectLabel}
						disabled={isDeadlineView && !selectedItem}
					/>
				</div>

				{/* Desktop WinRAR Bottom Status Bar */}
				<footer className="hidden shrink-0 items-center gap-1.5 border-t border-[var(--dp-bevel-hi)] bg-[var(--dp-glass-strong)] px-2.5 py-1 font-mono text-[10px] text-[var(--dp-muted)] md:flex">
					<span className="win-status-pane px-2 py-0.5 tabular-nums text-[var(--dp-ink)]">
						{data.totalUpcomingCount} upcoming
					</span>
					<span className="win-status-pane px-2 py-0.5 tabular-nums text-[var(--dp-ok)]">
						{data.totalSurvivedCount} survived
					</span>
					<span className="win-status-pane px-2 py-0.5 tabular-nums">
						Mood: {data.mood} ({data.stressPct}%)
					</span>
					<span className="win-status-pane min-w-0 flex-1 truncate px-2 py-0.5 text-[var(--dp-accent-2)]">
						{player.currentTrack
							? `${player.isPlaying ? "♫ Playing:" : "♪ Loaded:"} ${player.currentTrack.title}`
							: "♫ Jukebox idle"}
					</span>
					<span className="win-status-pane inline-flex items-center gap-1 px-2 py-0.5 text-[var(--dp-online)]">
						<span className="duepod-online-dot inline-block h-1.5 w-1.5 rounded-full" />
						ONLINE
					</span>
				</footer>
			</div>

			<SkinLibraryModal
				open={showSkinLibrary}
				activePreset={themeConfig.preset}
				saving={savingTheme}
				error={themeError}
				onSelect={onThemeChange}
				onClose={() => setShowSkinLibrary(false)}
			/>

			<CalendarFeedModal
				open={showCalendarModal}
				onClose={() => setShowCalendarModal(false)}
				onUnauthenticated={onUnauthenticated}
			/>

			{data.undoToast ? (
				<div
					inert={showSkinLibrary || showCalendarModal || undefined}
					className="win-raised duepod-undo-toast fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40 flex items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-xs text-[var(--dp-ink)] shadow-lg md:inset-x-auto md:top-auto md:right-4 md:bottom-4 md:w-96"
				>
					<span role="status" className="min-w-0 truncate">
						{data.undoToast.message}
					</span>
					<div className="flex shrink-0 items-center gap-1">
						<button
							type="button"
							onClick={() => void data.undoLastAction()}
							className="win-btn-accent duepod-focus h-6 px-2 text-[10px] font-bold uppercase"
						>
							Undo
						</button>
						<button
							type="button"
							aria-label="Dismiss undo notification"
							onClick={data.dismissUndoToast}
							className="win-btn duepod-focus flex h-6 w-6 items-center justify-center text-[10px] font-bold"
						>
							×
						</button>
					</div>
				</div>
			) : null}
		</div>
	);
}
