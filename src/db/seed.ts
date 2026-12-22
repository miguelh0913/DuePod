import { and, eq } from "drizzle-orm";
import { closeDb, getDb } from "./index";
import { courses, users } from "./schema";

const DEV_USER_EMAIL = "demo@duepod.edu";
const DEV_USER_USERNAME = "xX_demo_Xx";
const DEV_COURSE_CODE = "ORGO 201";

async function seed() {
	if (process.env.NODE_ENV === "production") {
		throw new Error("Refusing to run dev seed in production.");
	}

	const db = getDb();

	let [user] = await db
		.select()
		.from(users)
		.where(eq(users.email, DEV_USER_EMAIL))
		.limit(1);

	if (!user) {
		[user] = await db
			.insert(users)
			.values({
				email: DEV_USER_EMAIL,
				username: DEV_USER_USERNAME,
				themeConfig: { preset: "emo-dark" },
			})
			.returning();
	}

	if (!user) {
		throw new Error("Failed to seed dev user.");
	}

	const [existingCourse] = await db
		.select()
		.from(courses)
		.where(and(eq(courses.userId, user.id), eq(courses.code, DEV_COURSE_CODE)))
		.limit(1);

	if (!existingCourse) {
		await db.insert(courses).values({
			userId: user.id,
			code: DEV_COURSE_CODE,
			professor: "Dr. Skeleton",
			term: "Fall 2026",
		});
	}

	console.log(
		`Seeded dev user (${user.email}) and course (${DEV_COURSE_CODE}).`,
	);
}

seed()
	.catch((error) => {
		console.error("Seed failed:", error);
		process.exitCode = 1;
	})
	.finally(async () => {
		await closeDb();
	});
