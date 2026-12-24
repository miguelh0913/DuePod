import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import {
	CourseDeleteConflictError,
	createCourse,
	deleteCourse,
	updateCourse,
} from "./repository";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const COURSE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COURSE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function makeDeleteTxDb(options: {
	ownedCourseIds: string[];
	hasLinkedDeadline?: boolean;
	deletedRow?: boolean;
}) {
	const orderByMock = vi.fn();
	const forMock = vi
		.fn()
		.mockResolvedValue(options.ownedCourseIds.map((id) => ({ id })));

	orderByMock.mockReturnValue({ for: forMock });

	let selectCall = 0;
	const select = vi.fn(() => {
		selectCall += 1;
		if (selectCall === 1) {
			return {
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: orderByMock,
			};
		}
		return {
			from: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			limit: vi
				.fn()
				.mockResolvedValue(options.hasLinkedDeadline ? [{ id: "dl-1" }] : []),
		};
	});

	const returning = vi
		.fn()
		.mockResolvedValue(options.deletedRow === false ? [] : [{ id: COURSE_A }]);
	const deleteFn = vi.fn(() => ({
		where: vi.fn(() => ({ returning })),
	}));

	const tx = { select, delete: deleteFn };
	const db = {
		transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
			fn(tx),
		),
	} as unknown as Database;

	return { db, orderByMock, forMock, deleteFn };
}

describe("courses repository CRUD", () => {
	it("createCourse inserts scoped by userId and returns clean DTO", async () => {
		const created = {
			id: COURSE_A,
			code: "ORGO 201",
			professor: "Dr. Skeleton",
			term: "Fall 2026",
		};
		const valuesMock = vi.fn(() => ({
			returning: vi.fn().mockResolvedValue([created]),
		}));
		const db = {
			insert: vi.fn(() => ({ values: valuesMock })),
		} as unknown as Database;

		const result = await createCourse(
			USER_ID,
			{ code: "ORGO 201", professor: "Dr. Skeleton", term: "Fall 2026" },
			db,
		);

		expect(result).toEqual(created);
		expect(valuesMock).toHaveBeenCalledWith({
			userId: USER_ID,
			code: "ORGO 201",
			professor: "Dr. Skeleton",
			term: "Fall 2026",
		});
	});

	it("updateCourse returns null when missing or cross-user", async () => {
		const db = {
			update: vi.fn(() => ({
				set: vi.fn(() => ({
					where: vi.fn(() => ({
						returning: vi.fn().mockResolvedValue([]),
					})),
				})),
			})),
		} as unknown as Database;

		const result = await updateCourse(
			USER_ID,
			COURSE_A,
			{ term: "Spring" },
			db,
		);
		expect(result).toBeNull();
	});

	it("deleteCourse locks user courses deterministically with FOR UPDATE and returns false when missing", async () => {
		const { db, orderByMock, forMock, deleteFn } = makeDeleteTxDb({
			ownedCourseIds: [COURSE_B],
		});

		const result = await deleteCourse(USER_ID, COURSE_A, db);

		expect(result).toBe(false);
		expect(orderByMock).toHaveBeenCalledTimes(1);
		expect(forMock).toHaveBeenCalledWith("update");
		expect(deleteFn).not.toHaveBeenCalled();
	});

	it("deleteCourse throws last_course conflict when user owns only one course", async () => {
		const { db, deleteFn } = makeDeleteTxDb({
			ownedCourseIds: [COURSE_A],
		});

		await expect(deleteCourse(USER_ID, COURSE_A, db)).rejects.toMatchObject({
			name: CourseDeleteConflictError.name,
			reason: "last_course",
		});
		expect(deleteFn).not.toHaveBeenCalled();
	});

	it("deleteCourse throws has_deadlines conflict when deadlines reference the course", async () => {
		const { db, deleteFn } = makeDeleteTxDb({
			ownedCourseIds: [COURSE_A, COURSE_B],
			hasLinkedDeadline: true,
		});

		await expect(deleteCourse(USER_ID, COURSE_A, db)).rejects.toMatchObject({
			name: CourseDeleteConflictError.name,
			reason: "has_deadlines",
		});
		expect(deleteFn).not.toHaveBeenCalled();
	});

	it("deleteCourse deletes empty non-sole course and returns true", async () => {
		const { db, orderByMock, forMock, deleteFn } = makeDeleteTxDb({
			ownedCourseIds: [COURSE_A, COURSE_B],
			hasLinkedDeadline: false,
			deletedRow: true,
		});

		const result = await deleteCourse(USER_ID, COURSE_A, db);

		expect(result).toBe(true);
		expect(orderByMock).toHaveBeenCalledTimes(1);
		expect(forMock).toHaveBeenCalledWith("update");
		expect(deleteFn).toHaveBeenCalledTimes(1);
	});
});
