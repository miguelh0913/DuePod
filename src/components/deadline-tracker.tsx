"use client";

import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { AuthUserDTO } from "@/lib/auth/validation";
import { THEME_PRESETS, type ThemeConfig } from "@/lib/theme/presets";
import { type DuePodView, nextView, wrapIndex } from "@/lib/ui/duepod-view";
import { ClickWheel } from "./click-wheel";
import { CoursesPanel } from "./courses-panel";
import { HallOfFameView } from "./hall-of-fame-view";
import { SyllabusUploader } from "./syllabus-uploader";
import { useDuePodData } from "./use-duepod-data";
import { WallOfShameView } from "./wall-of-shame-view";

interface DeadlineTrackerProps {
	user: AuthUserDTO;
	themeConfig: ThemeConfig;
	savingTheme: boolean;
	themeError: string | null;
	savingHandle: boolean;
	handleError: string | null;
	onClearHandleError: () => void;
	signingOut: boolean;
	authError: string | null;
	onHandleChange: (nextUsername: string) => Promise<boolean>;
	onThemeChange: (next: ThemeConfig) => Promise<void>;
	onSignOut: () => Promise<void>;
	onUnauthenticated?: () => void;
}

const VIEW_META: Record<DuePodView, { label: string; shortLabel: string }> = {
	shame: { label: "Wall of Shame", shortLabel: "Shame" },
	fame: { label: "Hall of Fame", shortLabel: "Fame" },
	courses: { label: "Courses", shortLabel: "Classes" },
	syllabus: { label: "Syllabus PDF", shortLabel: "PDF" },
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
	signingOut,
	authError,
	onHandleChange,
	onThemeChange,
	onSignOut,
	onUnauthenticated,
}: DeadlineTrackerProps) {
	const data = useDuePodData({ onUnauthenticated });
	const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
	const [editingHandle, setEditingHandle] = useState(false);
	const [handleDraft, setHandleDraft] = useState(user.username);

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

	const registerItemRef = useCallback(
		(id: string, element: HTMLLIElement | null) => {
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
		function handleKeyDown(event: KeyboardEvent) {
			if (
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
			} else if (event.key === "Enter") {
				if (data.activeView === "shame" || data.activeView === "fame") {
					event.preventDefault();
					handleSelectAction();
				}
			}
		}

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [data.activeView, handleSelectAction, stepSelection]);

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
	};

	return (
		<div className="mx-auto flex h-dvh w-full max-w-6xl flex-col overflow-hidden p-2 sm:p-3 md:h-auto md:min-h-dvh md:overflow-visible md:p-6">
			<h1 className="sr-only">DuePod</h1>
			<div className="duepod-chassis flex min-h-0 flex-1 flex-col rounded-[2rem] border-2 p-2.5 sm:p-3 md:grid md:grid-cols-[270px_minmax(0,1fr)] md:gap-4 md:rounded-2xl md:p-4">
				{/* Desktop Sidebar */}
				<aside className="hidden md:flex md:flex-col md:justify-between md:gap-4 md:rounded-xl md:border md:border-[var(--dp-chassis-edge)] md:bg-[var(--dp-panel)] md:p-4">
					<div className="space-y-4">
						<div className="border-b border-[var(--dp-chassis-edge)] pb-3">
							<p
								aria-hidden="true"
								className="font-mono text-2xl font-extrabold tracking-tight text-[var(--dp-ink)]"
							>
								Due<span className="text-[var(--dp-accent)]">Pod</span>
							</p>
							{editingHandle ? (
								<form
									onSubmit={(event) => void submitHandleEditor(event)}
									className="mt-1.5 space-y-1.5"
								>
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
										className="duepod-input duepod-focus w-full rounded border px-2 py-1 font-mono text-xs"
									/>
									{handleError ? (
										<p
											role="alert"
											className="font-mono text-[10px] text-[var(--dp-danger)]"
										>
											{handleError}
										</p>
									) : null}
									<div className="flex gap-1.5">
										<button
											type="submit"
											disabled={savingHandle}
											className="duepod-btn-primary duepod-focus flex-1 rounded px-2 py-1 font-mono text-[10px] font-bold uppercase disabled:opacity-50"
										>
											{savingHandle ? "Saving..." : "Save"}
										</button>
										<button
											type="button"
											disabled={savingHandle}
											onClick={cancelHandleEditor}
											className="duepod-btn-ghost duepod-focus rounded px-2 py-1 font-mono text-[10px] uppercase disabled:opacity-50"
										>
											Cancel
										</button>
									</div>
								</form>
							) : (
								<div className="mt-1 flex items-center justify-between gap-2">
									<p className="min-w-0 font-mono text-xs font-bold text-[var(--dp-accent-2)] break-all">
										{user.username}
									</p>
									<button
										type="button"
										aria-label="Edit handle"
										onClick={openHandleEditor}
										className="duepod-btn-ghost duepod-focus shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider"
									>
										Edit
									</button>
								</div>
							)}
							<p className="mt-0.5 font-mono text-[10px] text-[var(--dp-muted)] break-all">
								{user.email}
							</p>
						</div>

						<div className="rounded-lg border border-[var(--dp-chassis-edge)] bg-[var(--dp-lcd-bg)] p-3 space-y-2">
							<div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider">
								<span className="text-[var(--dp-muted)]">Mood</span>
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

						<nav aria-label="DuePod views" className="space-y-1.5">
							{(Object.keys(VIEW_META) as DuePodView[]).map((viewKey) => {
								const active = data.activeView === viewKey;
								const count = viewCounts[viewKey];
								return (
									<button
										key={viewKey}
										type="button"
										aria-current={active ? "page" : undefined}
										onClick={() => data.setActiveView(viewKey)}
										className={`duepod-focus flex w-full items-center justify-between rounded-md border px-3 py-2 font-mono text-xs font-bold uppercase tracking-wider transition ${
											active
												? "border-[var(--dp-accent)] bg-[var(--dp-accent-soft)] text-[var(--dp-accent)]"
												: "border-transparent bg-transparent text-[var(--dp-ink)] hover:border-[var(--dp-chassis-edge)] hover:bg-[var(--dp-lcd-bg)]"
										}`}
									>
										<span>{VIEW_META[viewKey].label}</span>
										{viewKey !== "syllabus" ? (
											<span className="rounded bg-[var(--dp-lcd-bg)] px-1.5 py-0.5 text-[10px] text-[var(--dp-muted)]">
												{count}
											</span>
										) : null}
									</button>
								);
							})}
						</nav>

						<div className="space-y-2 border-t border-[var(--dp-chassis-edge)] pt-3">
							<p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--dp-muted)]">
								Skin Preset
							</p>
							<div className="grid grid-cols-3 gap-1.5">
								{THEME_PRESETS.map((preset) => {
									const isActive = themeConfig.preset === preset.id;
									return (
										<button
											key={preset.id}
											type="button"
											disabled={savingTheme}
											aria-pressed={isActive}
											aria-label={`Use ${preset.label} theme`}
											onClick={() =>
												void onThemeChange({
													preset: preset.id,
													scanlines: themeConfig.scanlines,
												})
											}
											className={`duepod-focus flex flex-col items-center gap-1 rounded border px-1.5 py-1.5 font-mono text-[9px] font-bold uppercase transition disabled:opacity-50 ${
												isActive
													? "border-[var(--dp-accent)] bg-[var(--dp-accent-soft)] text-[var(--dp-ink)]"
													: "border-[var(--dp-chassis-edge)] text-[var(--dp-muted)] hover:border-[var(--dp-ink)]"
											}`}
										>
											<span
												aria-hidden="true"
												data-swatch={preset.id}
												className="duepod-swatch h-3 w-full rounded-xs"
											/>
											<span>{preset.shortLabel}</span>
										</button>
									);
								})}
							</div>
							<label className="flex cursor-pointer items-center justify-between font-mono text-[11px] text-[var(--dp-muted)]">
								<span>LCD scanlines</span>
								<input
									type="checkbox"
									disabled={savingTheme}
									checked={themeConfig.scanlines}
									onChange={(event) =>
										void onThemeChange({
											preset: themeConfig.preset,
											scanlines: event.target.checked,
										})
									}
									className="accent-[var(--dp-accent)]"
								/>
							</label>
							{themeError ? (
								<p
									role="alert"
									className="font-mono text-[10px] text-[var(--dp-danger)]"
								>
									{themeError}
								</p>
							) : null}
						</div>
					</div>

					<div className="space-y-3 border-t border-[var(--dp-chassis-edge)] pt-3">
						<p className="font-mono text-[10px] text-[var(--dp-muted)]">
							Keys: <kbd className="text-[var(--dp-ink)]">j</kbd>/
							<kbd className="text-[var(--dp-ink)]">k</kbd> move &middot;{" "}
							<kbd className="text-[var(--dp-ink)]">Enter</kbd> survive
						</p>
						{authError ? (
							<p
								role="alert"
								className="font-mono text-[10px] text-[var(--dp-danger)]"
							>
								{authError}
							</p>
						) : null}
						<a
							href="/api/calendar/export.ics"
							download="duepod-deadlines.ics"
							className="duepod-btn-ghost duepod-focus flex w-full items-center justify-center rounded px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider"
						>
							Export .ics
						</a>
						<button
							type="button"
							disabled={signingOut}
							onClick={() => void onSignOut()}
							className="duepod-btn-ghost duepod-focus w-full rounded px-3 py-1.5 font-mono text-xs uppercase tracking-wider disabled:opacity-50"
						>
							{signingOut ? "Signing out..." : "Sign out"}
						</button>
					</div>
				</aside>

				{/* Mobile Compact Top Status Bar */}
				<header className="shrink-0 space-y-2 pb-2 md:hidden">
					<div className="flex items-center justify-between gap-2 px-1">
						<div className="flex min-w-0 items-center gap-2">
							<span className="font-mono text-sm font-extrabold tracking-tight text-[var(--dp-ink)]">
								Due<span className="text-[var(--dp-accent)]">Pod</span>
							</span>
							<button
								type="button"
								aria-label="Edit handle"
								onClick={() =>
									editingHandle ? cancelHandleEditor() : openHandleEditor()
								}
								className="duepod-focus min-w-0 truncate rounded px-1 py-0.5 text-left font-mono text-[10px] text-[var(--dp-accent-2)] underline decoration-dotted underline-offset-2"
							>
								{user.username}
							</button>
						</div>

						<div className="flex shrink-0 items-center gap-1.5">
							<div className="flex items-center gap-1">
								{THEME_PRESETS.map((preset) => (
									<button
										key={preset.id}
										type="button"
										disabled={savingTheme}
										aria-pressed={themeConfig.preset === preset.id}
										aria-label={`Switch to ${preset.label} theme`}
										onClick={() =>
											void onThemeChange({
												preset: preset.id,
												scanlines: themeConfig.scanlines,
											})
										}
										className={`duepod-focus h-5 w-5 rounded-full border p-0.5 ${
											themeConfig.preset === preset.id
												? "border-[var(--dp-ink)]"
												: "border-[var(--dp-chassis-edge)] opacity-70"
										}`}
									>
										<span
											aria-hidden="true"
											data-swatch={preset.id}
											className="duepod-swatch block h-full w-full rounded-full"
										/>
									</button>
								))}
							</div>
							<a
								href="/api/calendar/export.ics"
								download="duepod-deadlines.ics"
								aria-label="Export calendar (.ics)"
								className="duepod-btn-ghost duepod-focus rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase whitespace-nowrap"
							>
								.ICS
							</a>
							<button
								type="button"
								disabled={signingOut}
								onClick={() => void onSignOut()}
								className="duepod-btn-ghost duepod-focus rounded px-2 py-0.5 font-mono text-[10px] uppercase"
							>
								Out
							</button>
						</div>
					</div>

					{editingHandle ? (
						<form
							onSubmit={(event) => void submitHandleEditor(event)}
							className="space-y-1 px-1"
						>
							<div className="flex items-center gap-1.5">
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
									className="duepod-input duepod-focus min-w-0 flex-1 rounded border px-2 py-1 font-mono text-[11px]"
								/>
								<button
									type="submit"
									disabled={savingHandle}
									className="duepod-btn-primary duepod-focus shrink-0 rounded px-2 py-1 font-mono text-[10px] font-bold uppercase disabled:opacity-50"
								>
									Save
								</button>
								<button
									type="button"
									disabled={savingHandle}
									onClick={cancelHandleEditor}
									className="duepod-btn-ghost duepod-focus shrink-0 rounded px-2 py-1 font-mono text-[10px] uppercase disabled:opacity-50"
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

					<nav
						aria-label="Mobile views"
						className="grid grid-cols-4 gap-1 px-0.5"
					>
						{(Object.keys(VIEW_META) as DuePodView[]).map((viewKey) => {
							const active = data.activeView === viewKey;
							return (
								<button
									key={viewKey}
									type="button"
									aria-current={active ? "page" : undefined}
									onClick={() => data.setActiveView(viewKey)}
									className={`duepod-focus rounded border py-1 font-mono text-[10px] font-bold uppercase tracking-wider ${
										active
											? "border-[var(--dp-accent)] bg-[var(--dp-accent-soft)] text-[var(--dp-accent)]"
											: "border-[var(--dp-chassis-edge)] bg-[var(--dp-panel)] text-[var(--dp-muted)]"
									}`}
								>
									{VIEW_META[viewKey].shortLabel}
								</button>
							);
						})}
					</nav>
				</header>

				{/* Shared Recessed LCD Viewport */}
				<main className="duepod-lcd flex-1 min-h-0 overflow-y-auto overscroll-contain rounded-xl border-2 p-3 sm:p-4 md:min-h-[600px] md:overflow-visible md:p-5">
					<div className="relative z-20 space-y-4">
						{authError ? (
							<p
								role="alert"
								className="rounded border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-danger)] md:hidden"
							>
								{authError}
							</p>
						) : null}
						{themeError ? (
							<p
								role="alert"
								className="rounded border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-danger)] md:hidden"
							>
								{themeError}
							</p>
						) : null}
						{data.error ? (
							<p
								role="alert"
								className="rounded border border-[var(--dp-danger)] bg-[var(--dp-danger-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-danger)]"
							>
								{data.error}
							</p>
						) : null}
						{data.notice ? (
							<output className="block rounded border border-[var(--dp-ok)] bg-[var(--dp-ok-soft)] px-3 py-2 font-mono text-xs text-[var(--dp-ok)]">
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
								onSelectDeadline={data.setSelectedDeadlineId}
								onCreateDeadline={data.createDeadline}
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
					</div>
				</main>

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
		</div>
	);
}
