import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { type Database, getDb } from "@/db";
import { courses, deadlines } from "@/db/schema";
import type {
	CreateDeadlineInput,
	DeadlineDTO,
	DeadlineStatus,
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
			userId: deadlines.userId,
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
		.innerJoin(courses, eq(deadlines.courseId, courses.id))
		.where(whereClause)
		.orderBy(asc(deadlines.dueAt));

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
		userId: inserted.userId,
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

export async function updateDeadlineStatus(
	userId: string,
	id: string,
	status: DeadlineStatus,
	db?: Database,
): Promise<DeadlineDTO | null> {
	const client = db ?? getDb();
	const [updated] = await client
		.update(deadlines)
		.set({
			status,
			completedAt: status === "survived" ? new Date() : null,
		})
		.where(and(eq(deadlines.id, id), eq(deadlines.userId, userId)))
		.returning();

	if (!updated) {
		return null;
	}

	const [course] = await client
		.select({ code: courses.code })
		.from(courses)
		.where(and(eq(courses.id, updated.courseId), eq(courses.userId, userId)))
		.limit(1);

	if (!course) {
		return null;
	}

	return {
		id: updated.id,
		userId: updated.userId,
		courseId: updated.courseId,
		courseCode: course.code,
		title: updated.title,
		type: updated.type,
		dueAt: updated.dueAt.toISOString(),
		weightPct: updated.weightPct,
		status: updated.status,
		completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
	};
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
