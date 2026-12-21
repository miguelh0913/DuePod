import { sql } from "drizzle-orm";
import {
	check,
	index,
	jsonb,
	pgEnum,
	pgTable,
	real,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

export const deadlineTypeEnum = pgEnum("deadline_type", [
	"exam",
	"lab",
	"project",
	"quiz",
]);

export const deadlineStatusEnum = pgEnum("deadline_status", [
	"upcoming",
	"survived",
]);

export const users = pgTable("users", {
	id: uuid("id").defaultRandom().primaryKey(),
	email: text("email").notNull().unique(),
	username: text("username").notNull().unique(),
	themeConfig: jsonb("theme_config")
		.$type<Record<string, unknown>>()
		.notNull()
		.default({}),
	createdAt: timestamp("created_at", { withTimezone: true })
		.notNull()
		.defaultNow(),
});

export const courses = pgTable("courses", {
	id: uuid("id").defaultRandom().primaryKey(),
	userId: uuid("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
	code: text("code").notNull(),
	professor: text("professor"),
	term: text("term"),
	syllabusKey: text("syllabus_key"),
});

export const deadlines = pgTable(
	"deadlines",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		courseId: uuid("course_id")
			.notNull()
			.references(() => courses.id, { onDelete: "cascade" }),
		title: text("title").notNull(),
		type: deadlineTypeEnum("type").notNull(),
		dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
		weightPct: real("weight_pct").notNull(),
		status: deadlineStatusEnum("status").notNull().default("upcoming"),
		completedAt: timestamp("completed_at", { withTimezone: true }),
	},
	(table) => [
		check(
			"deadlines_weight_pct_range",
			sql`${table.weightPct} >= 0 AND ${table.weightPct} <= 100`,
		),
		index("deadlines_user_status_due_at_idx").on(
			table.userId,
			table.status,
			table.dueAt,
		),
	],
);

export type User = typeof users.$inferSelect;
export type Course = typeof courses.$inferSelect;
export type Deadline = typeof deadlines.$inferSelect;
export type NewDeadline = typeof deadlines.$inferInsert;
