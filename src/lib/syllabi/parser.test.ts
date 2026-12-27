import { describe, expect, it } from "vitest";
import {
	classifyDeadlineType,
	detectTermContext,
	parseDateFromLine,
	parseDeadlinesFromPdfLayout,
	parseDeadlinesFromSyllabusText,
	parseWeightFromText,
} from "./parser";
import { reconstructLinesFromPageSpans } from "./pdf";

const FIXED_NOW = new Date("2026-09-01T12:00:00.000Z");

describe("deterministic syllabus parser", () => {
	it("extracts prose deadlines from the real E2E fixture format", () => {
		const text = [
			"ORGO 201 Organic Chemistry Course Syllabus Fall 2026",
			"Midterm Exam worth 30 percent of final grade due in 7 days",
			"Lab Report 1 worth 15 percent of final grade due in 14 days",
		].join("\n");

		const items = parseDeadlinesFromSyllabusText(text, FIXED_NOW);
		expect(items).toEqual([
			{
				title: "Midterm Exam",
				type: "exam",
				dueAt: "2026-09-08T23:59:00.000Z",
				weightPct: 30,
			},
			{
				title: "Lab Report 1",
				type: "lab",
				dueAt: "2026-09-15T23:59:00.000Z",
				weightPct: 15,
			},
		]);
	});

	it("reconstructs multi-column PDF tables like pdfplumber and extracts rows accurately", () => {
		const lines = reconstructLinesFromPageSpans(1, [
			// Header row
			{ str: "Date", x: 50, y: 700, width: 25, height: 10 },
			{ str: "Topic", x: 140, y: 700, width: 30, height: 10 },
			{ str: "Assignment", x: 300, y: 700, width: 55, height: 10 },
			{ str: "Weight", x: 460, y: 700, width: 35, height: 10 },
			// Row 1 (quiz)
			{ str: "Sep 14", x: 50, y: 680, width: 35, height: 10 },
			{ str: "Alkanes", x: 140, y: 680, width: 40, height: 10 },
			{ str: "Syllabus Quiz", x: 300, y: 680, width: 65, height: 10 },
			{ str: "5%", x: 460, y: 680, width: 15, height: 10 },
			// Row 2 (lecture only — should be ignored)
			{ str: "Sep 16", x: 50, y: 660, width: 35, height: 10 },
			{ str: "Stereochemistry", x: 140, y: 660, width: 70, height: 10 },
			{ str: "Reading Ch. 3", x: 300, y: 660, width: 65, height: 10 },
			// Row 3 (exam)
			{ str: "Oct 20, 2026", x: 50, y: 640, width: 60, height: 10 },
			{ str: "Review", x: 140, y: 640, width: 35, height: 10 },
			{ str: "Midterm Exam 1", x: 300, y: 640, width: 75, height: 10 },
			{ str: "25%", x: 460, y: 640, width: 20, height: 10 },
			// Row 4 (holiday — should be ignored)
			{ str: "Nov 26", x: 50, y: 620, width: 35, height: 10 },
			{
				str: "Thanksgiving Break - No Class",
				x: 140,
				y: 620,
				width: 150,
				height: 10,
			},
			// Row 5 (project with final draft — must classify as project, NOT exam!)
			{ str: "2026-12-03", x: 50, y: 600, width: 55, height: 10 },
			{ str: "Synthesis", x: 140, y: 600, width: 45, height: 10 },
			{ str: "Final Draft Paper", x: 300, y: 600, width: 80, height: 10 },
			{ str: "20%", x: 460, y: 600, width: 20, height: 10 },
		]);

		const text = ["CHEM 202 Fall 2026", ...lines.map((l) => l.text)].join("\n");

		const items = parseDeadlinesFromPdfLayout({ lines, text }, FIXED_NOW);
		expect(items).toEqual([
			{
				title: "Syllabus Quiz",
				type: "quiz",
				dueAt: "2026-09-14T23:59:00.000Z",
				weightPct: 5,
			},
			{
				title: "Midterm Exam 1",
				type: "exam",
				dueAt: "2026-10-20T23:59:00.000Z",
				weightPct: 25,
			},
			{
				title: "Final Draft Paper",
				type: "project",
				dueAt: "2026-12-03T23:59:00.000Z",
				weightPct: 20,
			},
		]);
	});

	it("inherits weights from a grading breakdown section and parses times", () => {
		const text = [
			"CS 301 Systems Programming — Fall 2026",
			"Grading Breakdown",
			"Midterm 1: 20%",
			"Final Exam: 35%",
			"Lab Reports: 25%",
			"",
			"Course Schedule",
			"10/14 Midterm 1 at 5:00 pm",
			"12/15 Final Exam at noon",
			"11/02/2026 Homework 3 due 11:59 pm (100 pts)",
		].join("\n");

		const items = parseDeadlinesFromSyllabusText(text, FIXED_NOW);
		expect(items).toEqual([
			{
				title: "Midterm 1",
				type: "exam",
				dueAt: "2026-10-14T17:00:00.000Z",
				weightPct: 20,
			},
			{
				title: "Homework 3",
				type: "project",
				dueAt: "2026-11-02T23:59:00.000Z",
				weightPct: 0,
			},
			{
				title: "Final Exam",
				type: "exam",
				dueAt: "2026-12-15T12:00:00.000Z",
				weightPct: 35,
			},
		]);
	});

	it("rejects impossible dates, point ratios, noise lines, and deduplicates", () => {
		const text = [
			"BIO 101 Fall 2026",
			"Office Hours: Mon/Wed Oct 5",
			"Feb 31 Quiz 1",
			"Midterm Exam score 10/20 pts",
			"Nov 10 Lab 2 worth 12.5%",
			"Nov 10 Lab 2 worth 12.5%",
			"Spring Break Mar 15 - No Class",
		].join("\n");

		const items = parseDeadlinesFromSyllabusText(text, FIXED_NOW);
		expect(items).toEqual([
			{
				title: "Lab 2",
				type: "lab",
				dueAt: "2026-11-10T23:59:00.000Z",
				weightPct: 12.5,
			},
		]);
	});

	it("detects term context, weights, dates, and deadline types cleanly", () => {
		expect(detectTermContext("Spring 2027 Physics", FIXED_NOW)).toEqual({
			year: 2027,
			term: "spring",
		});
		expect(parseWeightFromText("worth 12.5 percent")).toBe(12.5);
		expect(parseWeightFromText("100 pts")).toBeNull();
		expect(
			parseDateFromLine("15 Oct 2026", { year: 2026, term: "fall" }, FIXED_NOW)
				?.date.toISOString()
				.slice(0, 10),
		).toBe("2026-10-15");
		expect(classifyDeadlineType("Final Exam")).toBe("exam");
		expect(classifyDeadlineType("Final Project Proposal")).toBe("project");
		expect(classifyDeadlineType("Wet Lab 4")).toBe("lab");
		expect(classifyDeadlineType("Pop Quiz 2")).toBe("quiz");
	});
});
