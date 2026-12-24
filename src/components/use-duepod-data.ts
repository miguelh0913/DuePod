"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
	CourseDTO,
	DeadlineDTO,
	DeadlineType,
} from "@/lib/deadlines/validation";
import type { MoodLabel } from "@/lib/mood/engine";
import {
	ALL_COURSES_FILTER,
	type DuePodView,
	partitionDeadlines,
} from "@/lib/ui/duepod-view";

export interface CreateDeadlinePayload {
	title: string;
	type: DeadlineType;
	dueAt: string;
	weightPct: number;
	courseId?: string;
}

export interface CourseMutationPayload {
	code: string;
	professor: string | null;
	term: string | null;
}

interface UseDuePodDataOptions {
	onUnauthenticated?: () => void;
}

async function readErrorMessage(
	response: Response,
	fallback: string,
): Promise<string> {
	try {
		const data = (await response.json()) as { error?: string };
		if (data.error && typeof data.error === "string") {
			return data.error;
		}
	} catch {
		// Ignore non-JSON error responses.
	}
	return fallback;
}

export function useDuePodData({ onUnauthenticated }: UseDuePodDataOptions) {
	const [deadlines, setDeadlines] = useState<DeadlineDTO[]>([]);
	const [courses, setCourses] = useState<CourseDTO[]>([]);
	const [mood, setMood] = useState<MoodLabel>("Chill");
	const [stressPct, setStressPct] = useState(0);

	const [loadingDeadlines, setLoadingDeadlines] = useState(true);
	const [loadingCourses, setLoadingCourses] = useState(true);
	const [submittingDeadline, setSubmittingDeadline] = useState(false);
	const [busyDeadlineId, setBusyDeadlineId] = useState<string | null>(null);
	const [creatingCourse, setCreatingCourse] = useState(false);
	const [busyCourseId, setBusyCourseId] = useState<string | null>(null);

	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const [activeView, setActiveView] = useState<DuePodView>("shame");
	const [courseFilter, setCourseFilter] = useState<string>(ALL_COURSES_FILTER);
	const [selectedDeadlineId, setSelectedDeadlineId] = useState<string | null>(
		null,
	);

	const loadDeadlines = useCallback(async () => {
		try {
			const response = await fetch("/api/deadlines", { cache: "no-store" });
			if (response.status === 401) {
				onUnauthenticated?.();
				return;
			}
			const data = (await response.json()) as {
				deadlines?: DeadlineDTO[];
				mood?: MoodLabel;
				stressPct?: number;
				error?: string;
			};
			if (!response.ok) {
				throw new Error(data.error ?? "Failed to load deadlines.");
			}
			setDeadlines(data.deadlines ?? []);
			setMood(data.mood ?? "Chill");
			setStressPct(data.stressPct ?? 0);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to load deadlines.",
			);
		} finally {
			setLoadingDeadlines(false);
		}
	}, [onUnauthenticated]);

	const loadCourses = useCallback(async () => {
		try {
			const response = await fetch("/api/courses", { cache: "no-store" });
			if (response.status === 401) {
				onUnauthenticated?.();
				return;
			}
			const data = (await response.json()) as {
				courses?: CourseDTO[];
				error?: string;
			};
			if (!response.ok) {
				throw new Error(data.error ?? "Failed to load courses.");
			}
			setCourses(data.courses ?? []);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to load courses.");
		} finally {
			setLoadingCourses(false);
		}
	}, [onUnauthenticated]);

	const refreshAll = useCallback(async () => {
		setError(null);
		await Promise.all([loadDeadlines(), loadCourses()]);
	}, [loadCourses, loadDeadlines]);

	useEffect(() => {
		void refreshAll();
	}, [refreshAll]);

	const partitioned = useMemo(
		() => partitionDeadlines(deadlines, courseFilter),
		[deadlines, courseFilter],
	);

	const activeList = useMemo(() => {
		if (activeView === "shame") return partitioned.shame;
		if (activeView === "fame") return partitioned.fame;
		return [];
	}, [activeView, partitioned.fame, partitioned.shame]);

	useEffect(() => {
		if (activeList.length === 0) {
			setSelectedDeadlineId(null);
			return;
		}
		setSelectedDeadlineId((current) => {
			if (current && activeList.some((item) => item.id === current)) {
				return current;
			}
			return activeList[0]?.id ?? null;
		});
	}, [activeList]);

	const clearMessages = useCallback(() => {
		setError(null);
		setNotice(null);
	}, []);

	const createDeadline = useCallback(
		async (payload: CreateDeadlinePayload): Promise<boolean> => {
			clearMessages();
			setSubmittingDeadline(true);
			try {
				const response = await fetch("/api/deadlines", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
				});
				if (response.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!response.ok) {
					throw new Error(
						await readErrorMessage(response, "Failed to create deadline."),
					);
				}
				setNotice(`Added "${payload.title}" to Wall of Shame.`);
				await loadDeadlines();
				return true;
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to create deadline.",
				);
				return false;
			} finally {
				setSubmittingDeadline(false);
			}
		},
		[clearMessages, loadDeadlines, onUnauthenticated],
	);

	const toggleDeadlineStatus = useCallback(
		async (deadline: DeadlineDTO): Promise<boolean> => {
			const nextStatus =
				deadline.status === "upcoming" ? "survived" : "upcoming";
			clearMessages();
			setBusyDeadlineId(deadline.id);
			try {
				const response = await fetch(`/api/deadlines/${deadline.id}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ status: nextStatus }),
				});
				if (response.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!response.ok) {
					throw new Error(
						await readErrorMessage(response, "Failed to update deadline."),
					);
				}
				setNotice(
					nextStatus === "survived"
						? `Survived "${deadline.title}"!`
						: `Restored "${deadline.title}" to Wall of Shame.`,
				);
				await loadDeadlines();
				return true;
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to update deadline.",
				);
				return false;
			} finally {
				setBusyDeadlineId(null);
			}
		},
		[clearMessages, loadDeadlines, onUnauthenticated],
	);

	const deleteDeadline = useCallback(
		async (deadlineId: string): Promise<boolean> => {
			clearMessages();
			setBusyDeadlineId(deadlineId);
			try {
				const response = await fetch(`/api/deadlines/${deadlineId}`, {
					method: "DELETE",
				});
				if (response.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!response.ok) {
					throw new Error(
						await readErrorMessage(response, "Failed to delete deadline."),
					);
				}
				setNotice("Deadline deleted.");
				await loadDeadlines();
				return true;
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to delete deadline.",
				);
				return false;
			} finally {
				setBusyDeadlineId(null);
			}
		},
		[clearMessages, loadDeadlines, onUnauthenticated],
	);

	const createCourse = useCallback(
		async (payload: CourseMutationPayload): Promise<boolean> => {
			clearMessages();
			setCreatingCourse(true);
			try {
				const response = await fetch("/api/courses", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
				});
				if (response.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!response.ok) {
					throw new Error(
						await readErrorMessage(response, "Failed to create course."),
					);
				}
				setNotice(`Added course ${payload.code}.`);
				await loadCourses();
				return true;
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to create course.",
				);
				return false;
			} finally {
				setCreatingCourse(false);
			}
		},
		[clearMessages, loadCourses, onUnauthenticated],
	);

	const updateCourse = useCallback(
		async (
			courseId: string,
			payload: Partial<CourseMutationPayload>,
		): Promise<boolean> => {
			clearMessages();
			setBusyCourseId(courseId);
			try {
				const response = await fetch(`/api/courses/${courseId}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
				});
				if (response.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!response.ok) {
					throw new Error(
						await readErrorMessage(response, "Failed to update course."),
					);
				}
				setNotice("Course updated.");
				await Promise.all([loadCourses(), loadDeadlines()]);
				return true;
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to update course.",
				);
				return false;
			} finally {
				setBusyCourseId(null);
			}
		},
		[clearMessages, loadCourses, loadDeadlines, onUnauthenticated],
	);

	const deleteCourse = useCallback(
		async (courseId: string): Promise<boolean> => {
			clearMessages();
			setBusyCourseId(courseId);
			try {
				const response = await fetch(`/api/courses/${courseId}`, {
					method: "DELETE",
				});
				if (response.status === 401) {
					onUnauthenticated?.();
					return false;
				}
				if (!response.ok) {
					throw new Error(
						await readErrorMessage(response, "Failed to delete course."),
					);
				}
				setCourseFilter((current) =>
					current === courseId ? ALL_COURSES_FILTER : current,
				);
				setNotice("Course deleted.");
				await loadCourses();
				return true;
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to delete course.",
				);
				return false;
			} finally {
				setBusyCourseId(null);
			}
		},
		[clearMessages, loadCourses, onUnauthenticated],
	);

	const totalUpcomingCount = useMemo(
		() => deadlines.filter((d) => d.status === "upcoming").length,
		[deadlines],
	);
	const totalSurvivedCount = useMemo(
		() => deadlines.filter((d) => d.status === "survived").length,
		[deadlines],
	);

	return {
		deadlines,
		courses,
		mood,
		stressPct,
		loading: loadingDeadlines || loadingCourses,
		loadingDeadlines,
		loadingCourses,
		submittingDeadline,
		busyDeadlineId,
		creatingCourse,
		busyCourseId,
		error,
		notice,
		activeView,
		setActiveView,
		courseFilter,
		setCourseFilter,
		selectedDeadlineId,
		setSelectedDeadlineId,
		partitioned,
		activeList,
		totalUpcomingCount,
		totalSurvivedCount,
		clearMessages,
		refreshAll,
		loadDeadlines,
		createDeadline,
		toggleDeadlineStatus,
		deleteDeadline,
		createCourse,
		updateCourse,
		deleteCourse,
	};
}
