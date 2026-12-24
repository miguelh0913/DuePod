import { describe, expect, it } from "vitest";
import {
	eduEmailSchema,
	otpCodeSchema,
	requestAuthSchema,
	updateProfileHandleSchema,
	usernameSchema,
	verifyAuthSchema,
} from "./validation";

describe("eduEmailSchema", () => {
	it("accepts and normalizes valid .edu email addresses", () => {
		const result = eduEmailSchema.safeParse("  Student.One@MIT.EDU  ");
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data).toBe("student.one@mit.edu");
		}

		expect(eduEmailSchema.safeParse("alex@cs.stanford.edu").success).toBe(true);
	});

	it("rejects non-.edu emails and lookalike domains", () => {
		const invalid = [
			"",
			"not-an-email",
			"user@gmail.com",
			"foo.edu@gmail.com",
			"user@evil.edu.com",
			"user@.edu",
			"user@school.edu.",
			"user@sub.edu.org",
		];

		for (const email of invalid) {
			expect(eduEmailSchema.safeParse(email).success).toBe(false);
		}
	});
});

describe("otpCodeSchema", () => {
	it("accepts 6-digit codes and trims whitespace", () => {
		const result = otpCodeSchema.safeParse(" 042198 ");
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data).toBe("042198");
		}
	});

	it("rejects non-6-digit or non-numeric codes", () => {
		for (const code of ["", "12345", "1234567", "12345a", "abcdef", "12 345"]) {
			expect(otpCodeSchema.safeParse(code).success).toBe(false);
		}
	});
});

describe("auth request/verify schemas", () => {
	it("rejects extra unexpected fields with strictObject", () => {
		expect(
			requestAuthSchema.safeParse({
				email: "a@mit.edu",
				userId: "11111111-1111-4111-8111-111111111111",
			}).success,
		).toBe(false);

		expect(
			verifyAuthSchema.safeParse({
				email: "a@mit.edu",
				code: "123456",
				role: "admin",
			}).success,
		).toBe(false);
	});
});

describe("usernameSchema and updateProfileHandleSchema", () => {
	it("accepts and trims valid Y2K handles", () => {
		const result = usernameSchema.safeParse("  xX_name_Xx  ");
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data).toBe("xX_name_Xx");
		}
		expect(usernameSchema.safeParse("emo-kid_08").success).toBe(true);
		expect(usernameSchema.safeParse("a1b").success).toBe(true);
		expect(usernameSchema.safeParse("a".repeat(24)).success).toBe(true);
	});

	it("rejects invalid handles and unexpected extra fields", () => {
		const invalid = [
			"",
			"ab",
			"a".repeat(25),
			"_nope",
			"nope_",
			"-nope",
			"nope-",
			"has space",
			"bad@char",
			"<script>",
		];
		for (const handle of invalid) {
			expect(usernameSchema.safeParse(handle).success).toBe(false);
		}
		expect(
			updateProfileHandleSchema.safeParse({
				username: "xX_name_Xx",
				extra: true,
			}).success,
		).toBe(false);
	});
});
