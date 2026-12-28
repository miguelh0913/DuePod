import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { type Database, getDb } from "@/db";
import { courses, deadlines } from "@/db/schema";
import type {
	BatchDeadlineItemInput,
	CourseDTO,
	CreateCourseInput,
	CreateDeadlineInput,
	DeadlineDTO,
	DeadlineStatus,
	UpdateCourseInput,
	UpdateDeadlineInput,
} from "./validation";

export class CourseNotFoundError extends Error {
	constructor(courseId?: string) {
		super(
			courseId
				? `Course ${courseId} was not found for this user.`
				: "No course found for this user. Run `pnpm db:seed` first.",
		);
		this.name = "CourseNotFoundError";
	}
}

export type CourseDeleteConflictReason = "has_deadlines" | "last_course";

export class CourseDeleteConflictError extends Error {
	readonly reason: CourseDeleteConflictReason;

	constructor(reason: CourseDeleteConflictReason, message: string) {
		super(message);
		this.name = "CourseDeleteConflictError";
		this.reason = reason;
	}
}

export async function listDeadlines(
	userId: string,
	status?: DeadlineStatus,
	db?: Database,
): Promise<DeadlineDTO[]> {
	const client = db ?? getDb();
	const whereClause = status
		? and(eq(deadlines.userId, userId), eq(deadlines.status, status))
		: eq(deadlines.userId, userId);

	const rows = await client
		.select({
			id: deadlines.id,
			courseId: deadlines.courseId,
			courseCode: courses.code,
			title: deadlines.title,
			type: deadlines.type,
			dueAt: deadlines.dueAt,
			weightPct: deadlines.weightPct,
			status: deadlines.status,
			completedAt: deadlines.completedAt,
		})
		.from(deadlines)
		.innerJoin(
			courses,
			and(eq(deadlines.courseId, courses.id), eq(courses.userId, userId)),
		)
		.where(whereClause)
		.orderBy(asc(deadlines.dueAt));

	return rows.map((row) => ({
		...row,
		dueAt: row.dueAt.toISOString(),
		completedAt: row.completedAt ? row.completedAt.toISOString() : null,
	}));
}

export async function getCourseForUser(
	userId: string,
	courseId: string,
	db?: Database,
): Promise<CourseDTO | null> {
	const client = db ?? getDb();
	const [course] = await client
		.select({
			id: courses.id,
			code: courses.code,
			professor: courses.professor,
			term: courses.term,
		})
		.from(courses)
		.where(and(eq(courses.id, courseId), eq(courses.userId, userId)))
		.limit(1);

	return course ?? null;
}

export async function listDeadlinesForExport(
	userId: string,
	options: { status?: DeadlineStatus; courseId?: string } = {},
	db?: Database,
): Promise<DeadlineDTO[]> {
	const client = db ?? getDb();
	const conditions = [eq(deadlines.userId, userId)];

	if (options.status) {
		conditions.push(eq(deadlines.status, options.status));
	}
	if (options.courseId) {
		conditions.push(eq(deadlines.courseId, options.courseId));
	}

	const rows = await client
		.select({
			id: deadlines.id,
			courseId: deadlines.courseId,
			courseCode: courses.code,
			title: deadlines.title,
			type: deadlines.type,
			dueAt: deadlines.dueAt,
			weightPct: deadlines.weightPct,
			status: deadlines.status,
			completedAt: deadlines.completedAt,
		})
		.from(deadlines)
		.innerJoin(
			courses,
			and(eq(deadlines.courseId, courses.id), eq(courses.userId, userId)),
		)
		.where(and(...conditions))
		.orderBy(asc(deadlines.dueAt), asc(deadlines.id));

	return rows.map((row) => ({
		...row,
		dueAt: row.dueAt.toISOString(),
		completedAt: row.completedAt ? row.completedAt.toISOString() : null,
	}));
}

export async function createDeadline(
	userId: string,
	input: CreateDeadlineInput,
	db?: Database,
): Promise<DeadlineDTO> {
	const client = db ?? getDb();

	const [course] = input.courseId
		? await client
				.select({ id: courses.id, code: courses.code })
				.from(courses)
				.where(and(eq(courses.id, input.courseId), eq(courses.userId, userId)))
				.limit(1)
		: await client
				.select({ id: courses.id, code: courses.code })
				.from(courses)
				.where(eq(courses.userId, userId))
				.orderBy(asc(courses.code))
				.limit(1);

	if (!course) {
		throw new CourseNotFoundError(input.courseId);
	}

	const [inserted] = await client
		.insert(deadlines)
		.values({
			userId,
			courseId: course.id,
			title: input.title,
			type: input.type,
			dueAt: new Date(input.dueAt),
			weightPct: input.weightPct,
			status: "upcoming",
		})
		.returning();

	if (!inserted) {
		throw new Error("Failed to insert deadline.");
	}

	return {
		id: inserted.id,
		courseId: inserted.courseId,
		courseCode: course.code,
		title: inserted.title,
		type: inserted.type,
		dueAt: inserted.dueAt.toISOString(),
		weightPct: inserted.weightPct,
		status: inserted.status,
		completedAt: inserted.completedAt
			? inserted.completedAt.toISOString()
			: null,
	};
}

export async function updateDeadline(
	userId: string,
	id: string,
	input: UpdateDeadlineInput,
	db?: Database,
): Promise<DeadlineDTO | null> {
	const client = db ?? getDb();
	return client.transaction(async (tx) => {
		let courseCode: string | null = null;
		if (input.courseId !== undefined) {
			const [targetCourse] = await tx
				.select({ code: courses.code })
				.from(courses)
				.where(and(eq(courses.id, input.courseId), eq(courses.userId, userId)))
				.for("key share")
				.limit(1);
			if (!targetCourse) {
				throw new CourseNotFoundError(input.courseId);
			}
			courseCode = targetCourse.code;
		}

		const updates: {
			title?: string;
			type?: DeadlineDTO["type"];
			dueAt?: Date;
			weightPct?: number;
			courseId?: string;
			status?: DeadlineStatus;
			completedAt?: Date | null;
		} = {};

		if (input.title !== undefined) updates.title = input.title;
		if (input.type !== undefined) updates.type = input.type;
		if (input.dueAt !== undefined) updates.dueAt = new Date(input.dueAt);
		if (input.weightPct !== undefined) updates.weightPct = input.weightPct;
		if (input.courseId !== undefined) updates.courseId = input.courseId;
		if (input.status !== undefined) {
			updates.status = input.status;
			updates.completedAt = input.status === "survived" ? new Date() : null;
		}

		const [updated] = await tx
			.update(deadlines)
			.set(updates)
			.where(and(eq(deadlines.id, id), eq(deadlines.userId, userId)))
			.returning();

		if (!updated) {
			return null;
		}

		if (courseCode === null) {
			const [course] = await tx
				.select({ code: courses.code })
				.from(courses)
				.where(
					and(eq(courses.id, updated.courseId), eq(courses.userId, userId)),
				)
				.limit(1);
			if (!course) {
				return null;
			}
			courseCode = course.code;
		}

		return {
			id: updated.id,
			courseId: updated.courseId,
			courseCode,
			title: updated.title,
			type: updated.type,
			dueAt: updated.dueAt.toISOString(),
			weightPct: updated.weightPct,
			status: updated.status,
			completedAt: updated.completedAt
				? updated.completedAt.toISOString()
				: null,
		};
	});
}

export async function deleteDeadline(
	userId: string,
	id: string,
	db?: Database,
): Promise<boolean> {
	const client = db ?? getDb();
	const [deleted] = await client
		.delete(deadlines)
		.where(and(eq(deadlines.id, id), eq(deadlines.userId, userId)))
		.returning({ id: deadlines.id });

	return Boolean(deleted);
}

export async function listCoursesForUser(
	userId: string,
	db?: Database,
): Promise<CourseDTO[]> {
	const client = db ?? getDb();
	return client
		.select({
			id: courses.id,
			code: courses.code,
			professor: courses.professor,
			term: courses.term,
		})
		.from(courses)
		.where(eq(courses.userId, userId))
		.orderBy(asc(courses.code));
}

export async function createCourse(
	userId: string,
	input: CreateCourseInput,
	db?: Database,
): Promise<CourseDTO> {
	const client = db ?? getDb();
	const [inserted] = await client
		.insert(courses)
		.values({
			userId,
			code: input.code,
			professor: input.professor ?? null,
			term: input.term ?? null,
		})
		.returning({
			id: courses.id,
			code: courses.code,
			professor: courses.professor,
			term: courses.term,
		});

	if (!inserted) {
		throw new Error("Failed to create course.");
	}

	return inserted;
}

export async function updateCourse(
	userId: string,
	id: string,
	input: UpdateCourseInput,
	db?: Database,
): Promise<CourseDTO | null> {
	const client = db ?? getDb();
	const updates: Partial<{
		code: string;
		professor: string | null;
		term: string | null;
	}> = {};

	if (input.code !== undefined) {
		updates.code = input.code;
	}
	if (input.professor !== undefined) {
		updates.professor = input.professor;
	}
	if (input.term !== undefined) {
		updates.term = input.term;
	}

	const [updated] = await client
		.update(courses)
		.set(updates)
		.where(and(eq(courses.id, id), eq(courses.userId, userId)))
		.returning({
			id: courses.id,
			code: courses.code,
			professor: courses.professor,
			term: courses.term,
		});

	return updated ?? null;
}

export async function deleteCourse(
	userId: string,
	id: string,
	db?: Database,
): Promise<boolean> {
	const client = db ?? getDb();

	return client.transaction(async (tx) => {
		const ownedCourses = await tx
			.select({ id: courses.id })
			.from(courses)
			.where(eq(courses.userId, userId))
			.orderBy(asc(courses.id))
			.for("update");

		if (!ownedCourses.some((course) => course.id === id)) {
			return false;
		}

		if (ownedCourses.length <= 1) {
			throw new CourseDeleteConflictError(
				"last_course",
				"Cannot delete your only course.",
			);
		}

		const [linkedDeadline] = await tx
			.select({ id: deadlines.id })
			.from(deadlines)
			.where(and(eq(deadlines.userId, userId), eq(deadlines.courseId, id)))
			.limit(1);

		if (linkedDeadline) {
			throw new CourseDeleteConflictError(
				"has_deadlines",
				"Cannot delete a course that still has deadlines. Delete its deadlines first.",
			);
		}

		const [deleted] = await tx
			.delete(courses)
			.where(and(eq(courses.id, id), eq(courses.userId, userId)))
			.returning({ id: courses.id });

		return Boolean(deleted);
	});
}

export async function createDeadlinesBatch(
	userId: string,
	items: BatchDeadlineItemInput[],
	db?: Database,
): Promise<DeadlineDTO[]> {
	const client = db ?? getDb();
	const uniqueCourseIds = Array.from(
		new Set(items.map((item) => item.courseId)),
	);

	return client.transaction(async (tx) => {
		const ownedCourses = await tx
			.select({ id: courses.id, code: courses.code })
			.from(courses)
			.where(
				and(eq(courses.userId, userId), inArray(courses.id, uniqueCourseIds)),
			);

		if (ownedCourses.length !== uniqueCourseIds.length) {
			const ownedIds = new Set(ownedCourses.map((course) => course.id));
			const missingId = uniqueCourseIds.find((id) => !ownedIds.has(id));
			throw new CourseNotFoundError(missingId);
		}

		const courseCodeById = new Map(
			ownedCourses.map((course) => [course.id, course.code]),
		);

		const inserted = await tx
			.insert(deadlines)
			.values(
				items.map((item) => ({
					userId,
					courseId: item.courseId,
					title: item.title,
					type: item.type,
					dueAt: new Date(item.dueAt),
					weightPct: item.weightPct,
					status: "upcoming" as const,
				})),
			)
			.returning();

		if (inserted.length !== items.length) {
			throw new Error("Failed to insert all batch deadlines.");
		}

		return inserted.map((row) => {
			const courseCode = courseCodeById.get(row.courseId);
			if (!courseCode) {
				throw new CourseNotFoundError(row.courseId);
			}
			return {
				id: row.id,
				courseId: row.courseId,
				courseCode,
				title: row.title,
				type: row.type,
				dueAt: row.dueAt.toISOString(),
				weightPct: row.weightPct,
				status: row.status,
				completedAt: row.completedAt ? row.completedAt.toISOString() : null,
			};
		});
	});
}
