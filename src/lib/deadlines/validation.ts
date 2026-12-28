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

export const exportCalendarQuerySchema = z.object({
	status: deadlineStatusSchema.optional().default("upcoming"),
	courseId: z.uuid("courseId must be a valid UUID.").optional(),
});

export const deadlineIdParamSchema = z.object({
	id: z.uuid("Deadline id must be a valid UUID."),
});

export const updateDeadlineSchema = z
	.strictObject({
		title: z
			.string()
			.trim()
			.min(1, "Title is required.")
			.max(200, "Title must be 200 characters or fewer.")
			.optional(),
		type: deadlineTypeSchema.optional(),
		dueAt: z.iso
			.datetime({
				message: "dueAt must be a valid ISO-8601 datetime.",
			})
			.optional(),
		weightPct: z
			.number()
			.finite("weightPct must be a finite number.")
			.min(0, "weightPct must be at least 0.")
			.max(100, "weightPct must be at most 100.")
			.optional(),
		courseId: z.uuid("courseId must be a valid UUID.").optional(),
		status: deadlineStatusSchema.optional(),
	})
	.refine(
		(value) =>
			value.title !== undefined ||
			value.type !== undefined ||
			value.dueAt !== undefined ||
			value.weightPct !== undefined ||
			value.courseId !== undefined ||
			value.status !== undefined,
		{ message: "At least one deadline field must be provided." },
	);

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

function nullableTrimmedString(max: number, label: string) {
	return z
		.union([
			z
				.string()
				.trim()
				.max(max, `${label} must be ${max} characters or fewer.`)
				.transform((value) => (value.length === 0 ? null : value)),
			z.null(),
		])
		.optional();
}

export const courseIdParamSchema = z.object({
	id: z.uuid("Course id must be a valid UUID."),
});

export const createCourseSchema = z.strictObject({
	code: z
		.string()
		.trim()
		.min(1, "Course code is required.")
		.max(40, "Course code must be 40 characters or fewer."),
	professor: nullableTrimmedString(120, "Professor"),
	term: nullableTrimmedString(60, "Term"),
});

export const updateCourseSchema = z
	.strictObject({
		code: z
			.string()
			.trim()
			.min(1, "Course code is required.")
			.max(40, "Course code must be 40 characters or fewer.")
			.optional(),
		professor: nullableTrimmedString(120, "Professor"),
		term: nullableTrimmedString(60, "Term"),
	})
	.refine(
		(value) =>
			value.code !== undefined ||
			value.professor !== undefined ||
			value.term !== undefined,
		{ message: "At least one course field must be provided." },
	);

export type DeadlineType = z.infer<typeof deadlineTypeSchema>;
export type DeadlineStatus = z.infer<typeof deadlineStatusSchema>;
export type CreateDeadlineInput = z.infer<typeof createDeadlineSchema>;
export type BatchDeadlineItemInput = z.infer<typeof batchDeadlineItemSchema>;
export type BatchCreateDeadlinesInput = z.infer<
	typeof batchCreateDeadlinesSchema
>;
export type ListDeadlinesQuery = z.infer<typeof listDeadlinesQuerySchema>;
export type ExportCalendarQuery = z.infer<typeof exportCalendarQuerySchema>;
export type UpdateDeadlineInput = z.infer<typeof updateDeadlineSchema>;
export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;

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
