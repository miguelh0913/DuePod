import { describe, expect, it } from "vitest";
import type { DeadlineDTO } from "@/lib/deadlines/validation";
import {
	escapeIcsText,
	foldIcsLine,
	formatUtcTimestamp,
	serializeDeadlinesToIcs,
} from "./ics";

const BASE_DEADLINE: DeadlineDTO = {
	id: "22222222-2222-4222-8222-222222222222",
	courseId: "33333333-3333-4333-8333-333333333333",
	courseCode: "ORGO 201",
	title: "Midterm Exam",
	type: "exam",
	dueAt: "2026-10-15T23:59:00.000Z",
	weightPct: 25,
	status: "upcoming",
	completedAt: null,
};

const FIXED_STAMP = new Date("2026-10-01T12:00:00.000Z");

describe("calendar ICS serializer", () => {
	it("emits a valid empty VCALENDAR with CRLF endings when there are no deadlines", () => {
		const ics = serializeDeadlinesToIcs([], { dtstamp: FIXED_STAMP });

		expect(ics.endsWith("\r\n")).toBe(true);
		// Ensure zero bare LF characters.
		expect(ics.replaceAll("\r\n", "")).not.toContain("\n");
		expect(ics.replaceAll("\r\n", "")).not.toContain("\r");

		expect(ics).toBe(
			[
				"BEGIN:VCALENDAR",
				"VERSION:2.0",
				"PRODID:-//DuePod//Deadlines//EN",
				"CALSCALE:GREGORIAN",
				"METHOD:PUBLISH",
				"X-WR-CALNAME:DuePod Deadlines",
				"END:VCALENDAR",
				"",
			].join("\r\n"),
		);
		expect(ics).not.toContain("BEGIN:VEVENT");
	});

	it("formats UTC timestamps cleanly as YYYYMMDDTHHMMSSZ", () => {
		expect(formatUtcTimestamp("2026-10-15T23:59:45.123Z")).toBe(
			"20261015T235945Z",
		);
		expect(formatUtcTimestamp(FIXED_STAMP)).toBe("20261001T120000Z");
		expect(() => formatUtcTimestamp("not-a-date")).toThrow();
	});

	it("serializes deadlines deterministically with opaque UID and 24-hour VALARM", () => {
		const earlier: DeadlineDTO = {
			...BASE_DEADLINE,
			id: "11111111-1111-4111-8111-111111111111",
			title: "Lab Quiz",
			type: "quiz",
			dueAt: "2026-10-10T15:00:00.000Z",
			weightPct: 5,
		};
		const ics = serializeDeadlinesToIcs([BASE_DEADLINE, earlier], {
			dtstamp: FIXED_STAMP,
		});

		const unfolded = ics.replaceAll("\r\n ", "");
		expect(unfolded.indexOf("Lab Quiz")).toBeLessThan(
			unfolded.indexOf("Midterm Exam"),
		);
		expect(unfolded).toContain(
			"UID:deadline-11111111-1111-4111-8111-111111111111@duepod.app\r\n",
		);
		expect(unfolded).toContain("DTSTAMP:20261001T120000Z\r\n");
		expect(unfolded).toContain("DTSTART:20261015T235900Z\r\n");
		expect(unfolded).toContain("DTEND:20261016T005900Z\r\n");
		expect(unfolded).toContain("SUMMARY:[ORGO 201] Midterm Exam\r\n");
		expect(unfolded).toContain(
			"DESCRIPTION:Course: ORGO 201\\nType: exam\\nWeight: 25%\\nStatus: upcoming\r\n",
		);
		expect(unfolded).toContain("BEGIN:VALARM\r\n");
		expect(unfolded).toContain("ACTION:DISPLAY\r\n");
		expect(unfolded).toContain("TRIGGER:-P1D\r\n");
		expect(unfolded).toContain(
			"DESCRIPTION:Due in 24 hours: [ORGO 201] Midterm Exam\r\n",
		);
		expect(unfolded).toContain("END:VALARM\r\n");
		expect(unfolded).not.toContain("userId");
		expect(unfolded).not.toContain("syllabusKey");
		expect(unfolded).not.toContain("r2ObjectKey");
	});

	it("escapes special RFC 5545 TEXT chars and neutralizes CRLF/control injection", () => {
		const raw =
			"Exam; Part 1, 2\\3\r\nBEGIN:VEVENT\r\nSUMMARY:FAKE\x00\x07\x1f\x7f";
		const escaped = escapeIcsText(raw);

		expect(escaped).toBe(
			"Exam\\; Part 1\\, 2\\\\3\\nBEGIN:VEVENT\\nSUMMARY:FAKE",
		);
		expect(escaped).not.toContain("\r");
		expect(escaped).not.toContain("\n");

		const injected: DeadlineDTO = {
			...BASE_DEADLINE,
			courseCode: "BIO,101;A",
			title: "Midterm, Ch. 1;2\\3\r\nATTENDEE:mailto:evil@example.com",
		};
		const ics = serializeDeadlinesToIcs([injected], { dtstamp: FIXED_STAMP });
		const unfolded = ics.replaceAll("\r\n ", "");
		const lines = unfolded.split("\r\n");

		// Ensure no injected property line exists.
		expect(lines.some((line) => line.startsWith("ATTENDEE:"))).toBe(false);
		expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(1);
		expect(unfolded).toContain(
			"SUMMARY:[BIO\\,101\\;A] Midterm\\, Ch. 1\\;2\\\\3\\nATTENDEE:mailto:evil@example.com\r\n",
		);
		// VALARM DESCRIPTION must be escaped in a single pass (no double escaping like \\, or \\;).
		expect(unfolded).toContain(
			"DESCRIPTION:Due in 24 hours: [BIO\\,101\\;A] Midterm\\, Ch. 1\\;2\\\\3\\nATTENDEE:mailto:evil@example.com\r\n",
		);
		expect(unfolded).not.toContain("\\\\\\,");
		expect(unfolded).not.toContain("\\\\\\;");
	});

	it("folds lines strictly at 75 UTF-8 octets without splitting multi-byte characters or emojis", () => {
		const input = `SUMMARY:${"é".repeat(20)}${"💀".repeat(20)}${"日本語".repeat(12)}`;
		const folded = foldIcsLine(input);
		const lines = folded.split("\r\n");

		expect(lines.length).toBeGreaterThan(1);
		for (let i = 0; i < lines.length; i += 1) {
			const line = lines[i] ?? "";
			expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
			if (i > 0) {
				expect(line.startsWith(" ")).toBe(true);
			}
			// Round-tripping UTF-8 must not introduce replacement characters (U+FFFD).
			expect(Buffer.from(line, "utf8").toString("utf8")).toBe(line);
			expect(line).not.toContain("\uFFFD");
		}

		// Unfolding must recover the exact original string.
		expect(folded.replaceAll("\r\n ", "")).toBe(input);
	});
});
