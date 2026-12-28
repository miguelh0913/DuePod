import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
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

export const parseJobStatusEnum = pgEnum("parse_job_status", [
	"pending_upload",
	"uploaded",
	"parsing",
	"completed",
	"failed",
]);

export const trackStatusEnum = pgEnum("track_status", [
	"pending_upload",
	"ready",
	"failed",
]);

export interface StoredDeadlineDraft {
	title: string;
	type: "exam" | "lab" | "project" | "quiz";
	dueAt: string;
	weightPct: number;
}

export const users = pgTable("users", {
	id: uuid("id").defaultRandom().primaryKey(),
	email: text("email").notNull().unique(),
	username: text("username").notNull().unique(),
	moodEmoji: text("mood_emoji"),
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

export const authTokens = pgTable(
	"auth_tokens",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		email: text("email").notNull(),
		codeHash: text("code_hash").notNull(),
		attempts: integer("attempts").notNull().default(0),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		consumedAt: timestamp("consumed_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		index("auth_tokens_email_created_at_idx").on(table.email, table.createdAt),
	],
);

export const sessions = pgTable(
	"sessions",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		tokenHash: text("token_hash").notNull().unique(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		revokedAt: timestamp("revoked_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const parseJobs = pgTable(
	"parse_jobs",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		r2ObjectKey: text("r2_object_key").notNull().unique(),
		originalFilename: text("original_filename").notNull(),
		fileSizeBytes: integer("file_size_bytes").notNull(),
		status: parseJobStatusEnum("status").notNull().default("pending_upload"),
		extractedItems: jsonb("extracted_items").$type<
			StoredDeadlineDraft[] | null
		>(),
		errorMessage: text("error_message"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		check(
			"parse_jobs_file_size_range",
			sql`${table.fileSizeBytes} > 0 AND ${table.fileSizeBytes} <= 10485760`,
		),
		index("parse_jobs_user_created_at_idx").on(
			table.userId,
			table.createdAt.desc(),
		),
	],
);

export const tracks = pgTable(
	"tracks",
	{
		id: uuid("id").defaultRandom().primaryKey(),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		r2ObjectKey: text("r2_object_key").notNull().unique(),
		title: text("title").notNull(),
		artist: text("artist"),
		originalFilename: text("original_filename").notNull(),
		fileSizeBytes: integer("file_size_bytes").notNull(),
		status: trackStatusEnum("status").notNull().default("pending_upload"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		check(
			"tracks_file_size_range",
			sql`${table.fileSizeBytes} > 0 AND ${table.fileSizeBytes} <= 15728640`,
		),
		index("tracks_user_created_at_idx").on(
			table.userId,
			table.createdAt.desc(),
		),
	],
);

export const calendarFeeds = pgTable("calendar_feeds", {
	id: uuid("id").defaultRandom().primaryKey(),
	userId: uuid("user_id")
		.notNull()
		.unique()
		.references(() => users.id, { onDelete: "cascade" }),
	tokenHash: text("token_hash").notNull().unique(),
	statusFilter: deadlineStatusEnum("status_filter")
		.notNull()
		.default("upcoming"),
	lastAccessedAt: timestamp("last_accessed_at", { withTimezone: true }),
	createdAt: timestamp("created_at", { withTimezone: true })
		.notNull()
		.defaultNow(),
	revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export type User = typeof users.$inferSelect;
export type Course = typeof courses.$inferSelect;
export type Deadline = typeof deadlines.$inferSelect;
export type NewDeadline = typeof deadlines.$inferInsert;
export type AuthToken = typeof authTokens.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type ParseJob = typeof parseJobs.$inferSelect;
export type NewParseJob = typeof parseJobs.$inferInsert;
export type ParseJobStatus = ParseJob["status"];
export type Track = typeof tracks.$inferSelect;
export type NewTrack = typeof tracks.$inferInsert;
export type TrackStatus = Track["status"];
export type CalendarFeed = typeof calendarFeeds.$inferSelect;
