"use client";

import type { CourseDTO, DeadlineDTO } from "@/lib/deadlines/validation";
import {
	ALL_COURSES_FILTER,
	type FameStats,
	formatWeight,
} from "@/lib/ui/duepod-view";
import { TrophyIcon } from "./retro-icons";

interface HallOfFameViewProps {
	items: DeadlineDTO[];
	stats: FameStats;
	courses: CourseDTO[];
	courseFilter: string;
	onCourseFilterChange: (courseId: string) => void;
	loading: boolean;
	busyDeadlineId: string | null;
	selectedDeadlineId: string | null;
	onSelectDeadline: (id: string) => void;
	onToggleStatus: (deadline: DeadlineDTO) => Promise<boolean>;
	onDeleteDeadline: (deadlineId: string) => Promise<boolean>;
	registerItemRef: (id: string, element: HTMLElement | null) => void;
}

export function HallOfFameView({
	items,
	stats,
	courses,
	courseFilter,
	onCourseFilterChange,
	loading,
	busyDeadlineId,
	selectedDeadlineId,
	onSelectDeadline,
	onToggleStatus,
	onDeleteDeadline,
	registerItemRef,
}: HallOfFameViewProps) {
	return (
		<section aria-labelledby="hall-of-fame-heading" className="space-y-3">
			<div className="myspace-banner flex items-center gap-2 pb-1.5">
				<TrophyIcon className="h-4 w-4" />
				<div>
					<h2
						id="hall-of-fame-heading"
						className="font-mono text-sm font-bold uppercase tracking-wider text-[var(--dp-ok)]"
					>
						Hall of Fame
					</h2>
					<p className="font-mono text-[10px] text-[var(--dp-muted)]">
						Every assignment you survived.
					</p>
				</div>
			</div>

			<div className="grid grid-cols-2 gap-2">
				<div className="win-raised p-2.5 font-mono">
					<p className="text-[10px] uppercase tracking-wider text-[var(--dp-muted)]">
						Survived
					</p>
					<p className="mt-0.5 text-2xl font-extrabold tabular-nums text-[var(--dp-ok)]">
						{stats.survivedCount}
					</p>
				</div>
				<div className="win-raised p-2.5 font-mono">
					<p className="text-[10px] uppercase tracking-wider text-[var(--dp-muted)]">
						Weight Conquered
					</p>
					<p className="mt-0.5 text-2xl font-extrabold tabular-nums text-[var(--dp-accent-2)]">
						{formatWeight(stats.weightConquered)}
					</p>
				</div>
			</div>

			<div className="flex flex-wrap items-center gap-1.5">
				<label
					htmlFor="fame-course-filter"
					className="font-mono text-[10px] uppercase tracking-wider text-[var(--dp-muted)]"
				>
					Filter:
				</label>
				<select
					id="fame-course-filter"
					value={courseFilter}
					onChange={(event) => onCourseFilterChange(event.target.value)}
					className="duepod-input px-2 py-1 font-mono text-xs"
				>
					<option value={ALL_COURSES_FILTER}>All courses</option>
					{courses.map((course) => (
						<option key={course.id} value={course.id}>
							{course.code}
						</option>
					))}
				</select>
			</div>

			<div className="win-sunken">
				<div
					aria-hidden="true"
					className="hidden items-center font-mono text-[10px] font-bold uppercase md:grid md:grid-cols-[5.5rem_minmax(0,1fr)_4.5rem_9rem_7.5rem]"
				>
					<span className="win-col-hdr px-2 py-1">Course</span>
					<span className="win-col-hdr px-2 py-1">Assignment</span>
					<span className="win-col-hdr px-2 py-1 text-right">Wt.</span>
					<span className="win-col-hdr px-2 py-1">Survived</span>
					<span className="win-col-hdr px-2 py-1 text-center">Actions</span>
				</div>

				{loading ? (
					<p className="p-4 font-mono text-xs text-[var(--dp-muted)]">
						Loading survived deadlines...
					</p>
				) : items.length === 0 ? (
					<div className="p-6 text-center font-mono">
						<p className="text-xs font-bold text-[var(--dp-muted)]">
							NO TROPHIES YET
						</p>
						<p className="mt-1 text-[11px] text-[var(--dp-muted)]">
							Mark an item Survived on the Wall of Shame to log it here.
						</p>
					</div>
				) : (
					<ul aria-label="Survived deadlines">
						{items.map((deadline, index) => {
							const isBusy = busyDeadlineId === deadline.id;
							const isSelected = selectedDeadlineId === deadline.id;
							const timestamp = deadline.completedAt ?? deadline.dueAt;
							const rowClass = isSelected
								? "duepod-archive-row-selected"
								: index % 2 === 1
									? "bg-[var(--dp-row-alt)] hover:bg-[var(--dp-row-hover)]"
									: "bg-[var(--dp-panel)] hover:bg-[var(--dp-row-hover)]";

							return (
								<li
									key={deadline.id}
									ref={(element) => registerItemRef(deadline.id, element)}
									aria-current={isSelected ? "true" : undefined}
									className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-y-1 border-b border-[var(--dp-chassis-edge)]/40 p-2 font-mono text-xs transition md:grid-cols-[5.5rem_minmax(0,1fr)_4.5rem_9rem_7.5rem] md:gap-0 md:p-0 ${rowClass}`}
								>
									{/* Course (desktop column) */}
									<span className="hidden truncate px-2 py-2 text-[10px] font-bold uppercase md:block">
										{deadline.courseCode}
									</span>

									{/* Title + compact mobile metadata */}
									<button
										type="button"
										onClick={() => onSelectDeadline(deadline.id)}
										className="duepod-focus min-w-0 text-left md:px-2 md:py-2"
									>
										<div className="mb-1 flex flex-wrap items-center gap-1 text-[9px] uppercase tracking-wider md:hidden">
											<span className="border border-current/40 px-1 py-0.5 font-bold">
												SURVIVED
											</span>
											<span className="border border-current/30 px-1 py-0.5 font-bold">
												{deadline.courseCode}
											</span>
											<span className="border border-current/40 px-1 py-0.5 font-bold tabular-nums">
												{formatWeight(deadline.weightPct)}
											</span>
										</div>
										<span className="block break-words font-bold line-through decoration-[var(--dp-ok)] md:truncate">
											{deadline.title}
										</span>
									</button>

									{/* Weight (desktop column) */}
									<span className="hidden px-2 py-2 text-right text-[11px] font-bold tabular-nums md:block">
										{formatWeight(deadline.weightPct)}
									</span>

									{/* Timestamp (desktop column) */}
									<time
										dateTime={timestamp}
										className="hidden truncate px-2 py-2 text-[10px] opacity-85 md:block"
									>
										{new Date(timestamp).toLocaleDateString()}
									</time>

									{/* Actions (single DOM copy!) */}
									<div className="flex shrink-0 items-center justify-center gap-1 self-start md:self-center md:px-1.5 md:py-1">
										<button
											type="button"
											disabled={isBusy}
											onClick={() => void onToggleStatus(deadline)}
											aria-label={`Restore ${deadline.title} to upcoming`}
											className="win-btn duepod-focus px-1.5 py-0.5 text-[10px] font-bold uppercase disabled:opacity-50"
										>
											Restore
										</button>
										<button
											type="button"
											disabled={isBusy}
											onClick={() => void onDeleteDeadline(deadline.id)}
											aria-label={`Delete ${deadline.title}`}
											className="win-btn-danger duepod-focus px-1.5 py-0.5 text-[10px] font-bold uppercase disabled:opacity-50"
										>
											Del
										</button>
									</div>
								</li>
							);
						})}
					</ul>
				)}
			</div>
		</section>
	);
}
