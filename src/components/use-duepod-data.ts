"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
	CourseDTO,
	DeadlineDTO,
	DeadlineType,
	UpdateDeadlineInput,
} from "@/lib/deadlines/validation";
import { computeMood } from "@/lib/mood/engine";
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

export interface UndoToastState {
	id: number;
	kind: "status" | "delete";
	deadline: DeadlineDTO;
	message: string;
}

const UNDO_TIMEOUT_MS = 5000;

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

	const [loadingDeadlines, setLoadingDeadlines] = useState(true);
	const [loadingCourses, setLoadingCourses] = useState(true);
	const [submittingDeadline, setSubmittingDeadline] = useState(false);
	const [busyDeadlineId, setBusyDeadlineId] = useState<string | null>(null);
	const [creatingCourse, setCreatingCourse] = useState(false);
	const [busyCourseId, setBusyCourseId] = useState<string | null>(null);

	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
	const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(
		() => new Set(),
	);
	const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const pendingDeleteRef = useRef<DeadlineDTO | null>(null);
	const inFlightDeletesRef = useRef<Map<string, Promise<boolean>>>(new Map());
	const deadlinesReqSeqRef = useRef(0);
	const confirmedDeletedIdsRef = useRef<Set<string>>(new Set());
	const undoHandledToastIdRef = useRef<number | null>(null);
	const toastSeqRef = useRef(0);
	const onUnauthenticatedRef = useRef(onUnauthenticated);
	useEffect(() => {
		onUnauthenticatedRef.current = onUnauthenticated;
	}, [onUnauthenticated]);

	const [activeView, setActiveView] = useState<DuePodView>("shame");
	const [courseFilter, setCourseFilter] = useState<string>(ALL_COURSES_FILTER);
	const [selectedDeadlineId, setSelectedDeadlineId] = useState<string | null>(
		null,
	);

	const loadDeadlines = useCallback(async () => {
		const seq = ++deadlinesReqSeqRef.current;
		try {
			const response = await fetch("/api/deadlines", { cache: "no-store" });
			if (seq !== deadlinesReqSeqRef.current) return;
			if (response.status === 401) {
				onUnauthenticatedRef.current?.();
				return;
			}
			const data = (await response.json()) as {
				deadlines?: DeadlineDTO[];
				error?: string;
			};
			if (seq !== deadlinesReqSeqRef.current) return;
			if (!response.ok) {
				throw new Error(data.error ?? "Failed to load deadlines.");
			}
			const deleted = confirmedDeletedIdsRef.current;
			const nextRows = data.deadlines ?? [];
			setDeadlines(
				deleted.size === 0
					? nextRows
					: nextRows.filter((d) => !deleted.has(d.id)),
			);
		} catch (err) {
			if (seq !== deadlinesReqSeqRef.current) return;
			setError(
				err instanceof Error ? err.message : "Failed to load deadlines.",
			);
		} finally {
			if (seq === deadlinesReqSeqRef.current) {
				setLoadingDeadlines(false);
			}
		}
	}, []);

	const loadCourses = useCallback(async () => {
		try {
			const response = await fetch("/api/courses", { cache: "no-store" });
			if (response.status === 401) {
				onUnauthenticatedRef.current?.();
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
	}, []);

	const refreshAll = useCallback(async () => {
		setError(null);
		await Promise.all([loadDeadlines(), loadCourses()]);
	}, [loadCourses, loadDeadlines]);

	useEffect(() => {
		void refreshAll();
	}, [refreshAll]);

	const visibleDeadlines = useMemo(
		() =>
			pendingDeleteIds.size === 0
				? deadlines
				: deadlines.filter((d) => !pendingDeleteIds.has(d.id)),
		[deadlines, pendingDeleteIds],
	);

	const effectiveMood = useMemo(
		() => computeMood(visibleDeadlines),
		[visibleDeadlines],
	);

	const partitioned = useMemo(
		() => partitionDeadlines(visibleDeadlines, courseFilter),
		[visibleDeadlines, courseFilter],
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

	const clearUndoTimer = useCallback(() => {
		if (undoTimerRef.current) {
			clearTimeout(undoTimerRef.current);
			undoTimerRef.current = null;
		}
	}, []);

	const commitPendingDelete = useCallback(
		(
			deadline: DeadlineDTO,
			options?: { keepalive?: boolean; skipReload?: boolean },
		): Promise<boolean> => {
			const existing = inFlightDeletesRef.current.get(deadline.id);
			if (existing) {
				return existing;
			}
			const task = (async () => {
				try {
					const response = await fetch(`/api/deadlines/${deadline.id}`, {
						method: "DELETE",
						keepalive: options?.keepalive,
					});
					if (response.status === 401) {
						onUnauthenticatedRef.current?.();
						return false;
					}
					if (!response.ok && response.status !== 404) {
						throw new Error(
							await readErrorMessage(response, "Failed to delete deadline."),
						);
					}
					confirmedDeletedIdsRef.current.add(deadline.id);
					setDeadlines((current) =>
						current.filter((d) => d.id !== deadline.id),
					);
					if (
						response.status !== 404 &&
						!options?.keepalive &&
						!options?.skipReload
					) {
						await loadDeadlines();
					}
					return true;
				} catch (err) {
					setError(
						err instanceof Error ? err.message : "Failed to delete deadline.",
					);
					return false;
				} finally {
					inFlightDeletesRef.current.delete(deadline.id);
					setPendingDeleteIds((current) => {
						if (!current.has(deadline.id)) return current;
						const next = new Set(current);
						next.delete(deadline.id);
						return next;
					});
				}
			})();
			inFlightDeletesRef.current.set(deadline.id, task);
			return task;
		},
		[loadDeadlines],
	);

	const flushPendingDelete = useCallback(
		async (options?: {
			skipReload?: boolean;
			keepalive?: boolean;
		}): Promise<boolean> => {
			const pending = pendingDeleteRef.current;
			const tasks = [...inFlightDeletesRef.current.values()];
			if (pending) {
				clearUndoTimer();
				setUndoToast(null);
				pendingDeleteRef.current = null;
				tasks.push(
					commitPendingDelete(pending, {
						skipReload: options?.skipReload,
						keepalive: options?.keepalive,
					}),
				);
			}
			if (tasks.length === 0) {
				return true;
			}
			const results = await Promise.all(tasks);
			return results.every(Boolean);
		},
		[clearUndoTimer, commitPendingDelete],
	);

	const dismissUndoToast = useCallback(() => {
		clearUndoTimer();
		setUndoToast(null);
		void flushPendingDelete({ keepalive: true });
	}, [clearUndoTimer, flushPendingDelete]);

	useEffect(() => {
		const flushOnHide = () => {
			const pending = pendingDeleteRef.current;
			if (!pending) return;
			clearUndoTimer();
			setUndoToast(null);
			pendingDeleteRef.current = null;
			void commitPendingDelete(pending, { keepalive: true });
		};
		const onVisibilityChange = () => {
			if (document.visibilityState === "hidden") {
				flushOnHide();
			}
		};
		window.addEventListener("beforeunload", flushOnHide);
		window.addEventListener("pagehide", flushOnHide);
		document.addEventListener("visibilitychange", onVisibilityChange);
		return () => {
			window.removeEventListener("beforeunload", flushOnHide);
			window.removeEventListener("pagehide", flushOnHide);
			document.removeEventListener("visibilitychange", onVisibilityChange);
			clearUndoTimer();
		};
	}, [clearUndoTimer, commitPendingDelete]);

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

	const updateDeadline = useCallback(
		async (
			deadlineId: string,
			payload: UpdateDeadlineInput,
			customNotice?: string,
		): Promise<boolean> => {
			clearMessages();
			setBusyDeadlineId(deadlineId);
			try {
				const response = await fetch(`/api/deadlines/${deadlineId}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
				});
				if (response.status === 401) {
					onUnauthenticatedRef.current?.();
					return false;
				}
				if (!response.ok) {
					throw new Error(
						await readErrorMessage(response, "Failed to update deadline."),
					);
				}
				setNotice(customNotice ?? "Deadline updated.");
				await loadDeadlines();
				return true;
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to update deadline.",
				);
				return false;
			} finally {
				setBusyDeadlineId((current) =>
					current === deadlineId ? null : current,
				);
			}
		},
		[clearMessages, loadDeadlines],
	);

	const toggleDeadlineStatus = useCallback(
		async (deadline: DeadlineDTO): Promise<boolean> => {
			const nextStatus =
				deadline.status === "upcoming" ? "survived" : "upcoming";
			clearMessages();
			const seq = ++toastSeqRef.current;
			setBusyDeadlineId(deadline.id);
			try {
				const response = await fetch(`/api/deadlines/${deadline.id}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ status: nextStatus }),
				});
				if (response.status === 401) {
					onUnauthenticatedRef.current?.();
					return false;
				}
				if (!response.ok) {
					throw new Error(
						await readErrorMessage(response, "Failed to update deadline."),
					);
				}
				if (seq === toastSeqRef.current && !pendingDeleteRef.current) {
					clearUndoTimer();
					setUndoToast({
						id: seq,
						kind: "status",
						deadline,
						message:
							nextStatus === "survived"
								? `Survived "${deadline.title}".`
								: `Restored "${deadline.title}".`,
					});
					undoTimerRef.current = setTimeout(() => {
						setUndoToast(null);
						undoTimerRef.current = null;
					}, UNDO_TIMEOUT_MS);
				}
				await loadDeadlines();
				return true;
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to update deadline.",
				);
				return false;
			} finally {
				setBusyDeadlineId((current) =>
					current === deadline.id ? null : current,
				);
			}
		},
		[clearMessages, clearUndoTimer, loadDeadlines],
	);

	const deleteDeadline = useCallback(
		async (deadlineId: string): Promise<boolean> => {
			const target = deadlines.find((d) => d.id === deadlineId);
			if (!target) {
				return false;
			}
			clearMessages();
			clearUndoTimer();
			const previousPending = pendingDeleteRef.current;
			if (previousPending && previousPending.id !== deadlineId) {
				pendingDeleteRef.current = null;
				void commitPendingDelete(previousPending, {
					keepalive: true,
					skipReload: true,
				});
			}
			pendingDeleteRef.current = target;
			setPendingDeleteIds((current) => {
				const next = new Set(current);
				next.add(deadlineId);
				return next;
			});
			toastSeqRef.current += 1;
			setUndoToast({
				id: toastSeqRef.current,
				kind: "delete",
				deadline: target,
				message: `Deleted "${target.title}".`,
			});
			undoTimerRef.current = setTimeout(() => {
				const pending = pendingDeleteRef.current;
				undoTimerRef.current = null;
				setUndoToast(null);
				if (pending?.id === deadlineId) {
					pendingDeleteRef.current = null;
					void commitPendingDelete(pending);
				}
			}, UNDO_TIMEOUT_MS);
			return true;
		},
		[clearMessages, clearUndoTimer, commitPendingDelete, deadlines],
	);

	const undoLastAction = useCallback(async (): Promise<void> => {
		const toast = undoToast;
		if (!toast || undoHandledToastIdRef.current === toast.id) return;
		undoHandledToastIdRef.current = toast.id;
		clearUndoTimer();
		setUndoToast(null);
		if (toast.kind === "delete") {
			if (pendingDeleteRef.current?.id !== toast.deadline.id) {
				return;
			}
			pendingDeleteRef.current = null;
			setPendingDeleteIds((current) => {
				if (!current.has(toast.deadline.id)) return current;
				const next = new Set(current);
				next.delete(toast.deadline.id);
				return next;
			});
			clearMessages();
			setNotice(`Restored "${toast.deadline.title}".`);
			return;
		}
		const noticeMessage =
			toast.deadline.status === "survived"
				? `Moved "${toast.deadline.title}" back to Hall of Fame.`
				: `Restored "${toast.deadline.title}" to Wall of Shame.`;
		await updateDeadline(
			toast.deadline.id,
			{ status: toast.deadline.status },
			noticeMessage,
		);
	}, [clearMessages, clearUndoTimer, undoToast, updateDeadline]);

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
				const flushed = await flushPendingDelete();
				if (!flushed) {
					return false;
				}
				const response = await fetch(`/api/courses/${courseId}`, {
					method: "DELETE",
				});
				if (response.status === 401) {
					onUnauthenticatedRef.current?.();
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
		[clearMessages, flushPendingDelete, loadCourses],
	);

	const totalUpcomingCount = useMemo(
		() => visibleDeadlines.filter((d) => d.status === "upcoming").length,
		[visibleDeadlines],
	);
	const totalSurvivedCount = useMemo(
		() => visibleDeadlines.filter((d) => d.status === "survived").length,
		[visibleDeadlines],
	);

	return {
		deadlines: visibleDeadlines,
		courses,
		mood: effectiveMood.mood,
		stressPct: effectiveMood.stressPct,
		loading: loadingDeadlines || loadingCourses,
		loadingDeadlines,
		loadingCourses,
		submittingDeadline,
		busyDeadlineId,
		creatingCourse,
		busyCourseId,
		error,
		notice,
		undoToast,
		undoLastAction,
		dismissUndoToast,
		flushPendingDelete,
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
		updateDeadline,
		toggleDeadlineStatus,
		deleteDeadline,
		createCourse,
		updateCourse,
		deleteCourse,
	};
}
