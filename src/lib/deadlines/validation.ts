import { z } from "zod";

export const deadlineTypeSchema = z.enum(["exam", "lab", "project", "quiz"]);
export const deadlineStatusSchema = z.enum(["upcoming", "survived"]);

export const createDeadlineSchema = z.object({
	title: z
		.string()
		.trim()
		.min(1, "Title is required.")
		.max(200, "Title must be 200 characters or fewer."),
	type: deadlineTypeSchema,
	dueAt: z.iso.datetime({
		message: "dueAt must be a valid ISO-8601 datetime.",
	}),
	weightPct: z
		.number()
		.finite("weightPct must be a finite number.")
		.min(0, "weightPct must be at least 0.")
		.max(100, "weightPct must be at most 100."),
	courseId: z.uuid("courseId must be a valid UUID.").optional(),
});

export const listDeadlinesQuerySchema = z.object({
	status: deadlineStatusSchema.optional(),
});

export const deadlineIdParamSchema = z.object({
	id: z.uuid("Deadline id must be a valid UUID."),
});

export const updateDeadlineSchema = z.strictObject({
	status: deadlineStatusSchema,
});

export const batchDeadlineItemSchema = z.strictObject({
	title: z
		.string()
		.trim()
		.min(1, "Title is required.")
		.max(200, "Title must be 200 characters or fewer."),
	type: deadlineTypeSchema,
	dueAt: z.iso.datetime({
		message: "dueAt must be a valid ISO-8601 datetime.",
	}),
	weightPct: z
		.number()
		.finite("weightPct must be a finite number.")
		.min(0, "weightPct must be at least 0.")
		.max(100, "weightPct must be at most 100."),
	courseId: z.uuid("courseId must be a valid UUID."),
});

export const batchCreateDeadlinesSchema = z.strictObject({
	items: z
		.array(batchDeadlineItemSchema)
		.min(1, "At least one deadline is required.")
		.max(50, "At most 50 deadlines can be created at once."),
});

export type DeadlineType = z.infer<typeof deadlineTypeSchema>;
export type DeadlineStatus = z.infer<typeof deadlineStatusSchema>;
export type CreateDeadlineInput = z.infer<typeof createDeadlineSchema>;
export type BatchDeadlineItemInput = z.infer<typeof batchDeadlineItemSchema>;
export type BatchCreateDeadlinesInput = z.infer<
	typeof batchCreateDeadlinesSchema
>;
export type ListDeadlinesQuery = z.infer<typeof listDeadlinesQuerySchema>;
export type UpdateDeadlineInput = z.infer<typeof updateDeadlineSchema>;

export interface CourseDTO {
	id: string;
	code: string;
	professor: string | null;
	term: string | null;
}

export interface DeadlineDTO {
	id: string;
	courseId: string;
	courseCode: string;
	title: string;
	type: DeadlineType;
	dueAt: string;
	weightPct: number;
	status: DeadlineStatus;
	completedAt: string | null;
}
