"use client";

import type { CourseDTO, DeadlineDTO } from "@/lib/deadlines/validation";
import {
	ALL_COURSES_FILTER,
	type FameStats,
	formatWeight,
} from "@/lib/ui/duepod-view";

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
	registerItemRef: (id: string, element: HTMLLIElement | null) => void;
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
		<section aria-labelledby="hall-of-fame-heading" className="space-y-4">
			<div className="border-b border-[var(--dp-chassis-edge)] pb-2">
				<h2
					id="hall-of-fame-heading"
					className="font-mono text-sm font-bold uppercase tracking-wider text-[var(--dp-ok)]"
				>
					Hall of Fame
				</h2>
				<p className="font-mono text-[11px] text-[var(--dp-muted)]">
					Every assignment you survived.
				</p>
			</div>

			<div className="grid grid-cols-2 gap-2.5">
				<div className="rounded-lg border border-[var(--dp-ok)]/50 bg-[var(--dp-ok-soft)] p-3 font-mono">
					<p className="text-[10px] uppercase tracking-wider text-[var(--dp-muted)]">
						Survived
					</p>
					<p className="mt-1 text-2xl font-extrabold text-[var(--dp-ok)]">
						{stats.survivedCount}
					</p>
				</div>
				<div className="rounded-lg border border-[var(--dp-accent-2)]/50 bg-[var(--dp-panel)] p-3 font-mono">
					<p className="text-[10px] uppercase tracking-wider text-[var(--dp-muted)]">
						Weight Conquered
					</p>
					<p className="mt-1 text-2xl font-extrabold text-[var(--dp-accent-2)]">
						{formatWeight(stats.weightConquered)}
					</p>
				</div>
			</div>

			<div className="flex flex-wrap items-center gap-2">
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
					className="duepod-input rounded px-2 py-1 font-mono text-xs"
				>
					<option value={ALL_COURSES_FILTER}>All courses</option>
					{courses.map((course) => (
						<option key={course.id} value={course.id}>
							{course.code}
						</option>
					))}
				</select>
			</div>

			{loading ? (
				<p className="font-mono text-xs text-[var(--dp-muted)]">
					Loading survived deadlines...
				</p>
			) : items.length === 0 ? (
				<div className="rounded-lg border border-dashed border-[var(--dp-chassis-edge)] p-5 text-center font-mono">
					<p className="text-xs font-bold text-[var(--dp-muted)]">
						NO TROPHIES YET
					</p>
					<p className="mt-1 text-[11px] text-[var(--dp-muted)]">
						Mark an item Survived on the Wall of Shame to log it here.
					</p>
				</div>
			) : (
				<ul className="space-y-2" aria-label="Survived deadlines">
					{items.map((deadline) => {
						const isBusy = busyDeadlineId === deadline.id;
						const isSelected = selectedDeadlineId === deadline.id;
						const timestamp = deadline.completedAt ?? deadline.dueAt;

						return (
							<li
								key={deadline.id}
								ref={(element) => registerItemRef(deadline.id, element)}
								aria-current={isSelected ? "true" : undefined}
								className={`rounded-lg border p-3 transition ${
									isSelected
										? "border-[var(--dp-accent)] bg-[var(--dp-accent-soft)]"
										: "border-[var(--dp-ok)]/40 bg-[var(--dp-panel)]"
								}`}
							>
								<div className="flex flex-wrap items-start justify-between gap-2">
									<button
										type="button"
										onClick={() => onSelectDeadline(deadline.id)}
										className="duepod-focus min-w-0 flex-1 text-left"
									>
										<div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider">
											<span className="rounded border border-[var(--dp-ok)] bg-[var(--dp-ok-soft)] px-1.5 py-0.5 font-bold text-[var(--dp-ok)]">
												SURVIVED
											</span>
											<span className="rounded border border-[var(--dp-chassis-edge)] bg-[var(--dp-lcd-bg)] px-1.5 py-0.5 text-[var(--dp-ink)]">
												{deadline.courseCode}
											</span>
											<span className="rounded border border-[var(--dp-accent-2)]/60 px-1.5 py-0.5 font-bold text-[var(--dp-accent-2)]">
												{formatWeight(deadline.weightPct)}
											</span>
										</div>
										<p className="mt-1.5 font-mono text-sm font-bold text-[var(--dp-ink)] line-through decoration-[var(--dp-ok)]/70 break-words">
											{deadline.title}
										</p>
										<p className="mt-0.5 font-mono text-[11px] text-[var(--dp-muted)]">
											Survived{" "}
											<time dateTime={timestamp}>
												{new Date(timestamp).toLocaleString()}
											</time>
										</p>
									</button>

									<div className="flex shrink-0 gap-1.5">
										<button
											type="button"
											disabled={isBusy}
											onClick={() => void onToggleStatus(deadline)}
											aria-label={`Restore ${deadline.title} to upcoming`}
											className="duepod-btn-ghost duepod-focus rounded px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider disabled:opacity-50"
										>
											Restore
										</button>
										<button
											type="button"
											disabled={isBusy}
											onClick={() => void onDeleteDeadline(deadline.id)}
											aria-label={`Delete ${deadline.title}`}
											className="duepod-focus rounded border border-[var(--dp-danger)]/60 bg-[var(--dp-danger-soft)] px-2 py-1 font-mono text-[11px] uppercase tracking-wider text-[var(--dp-danger)] hover:border-[var(--dp-danger)] disabled:opacity-50"
										>
											Del
										</button>
									</div>
								</div>
							</li>
						);
					})}
				</ul>
			)}
		</section>
	);
}
