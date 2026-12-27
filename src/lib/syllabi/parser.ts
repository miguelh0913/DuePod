import type { DeadlineType } from "@/lib/deadlines/validation";
import type { PdfLayout, PdfLayoutLine } from "./pdf";
import {
	type DeadlineDraft,
	extractionResultSchema,
	MAX_EXTRACTED_ITEMS,
} from "./validation";

const MONTH_INDEX: Record<string, number> = {
	jan: 0,
	january: 0,
	feb: 1,
	february: 1,
	mar: 2,
	march: 2,
	apr: 3,
	april: 3,
	may: 4,
	jun: 5,
	june: 5,
	jul: 6,
	july: 6,
	aug: 7,
	august: 7,
	sep: 8,
	sept: 8,
	september: 8,
	oct: 9,
	october: 9,
	nov: 10,
	november: 10,
	dec: 11,
	december: 11,
};

const MONTH_PATTERN =
	"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const MONTH_DAY_YEAR_REGEX = new RegExp(
	`\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`,
	"i",
);
const DAY_MONTH_YEAR_REGEX = new RegExp(
	`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\.?(?:,?\\s*(\\d{4}))?\\b`,
	"i",
);
const ISO_DATE_REGEX = /\b(\d{4})-(\d{2})-(\d{2})\b/;
const SLASH_DATE_REGEX =
	/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b(?!\s*(?:pts?|points?)\b)/i;
const RELATIVE_DAYS_REGEX = /\b(?:due\s+)?in\s+(\d{1,3})\s+days?\b/i;

const TIME_REGEX = /\b(\d{1,2}):(\d{2})\s*(am|pm)?\b|\b(noon|midnight)\b/i;
const PERCENT_WEIGHT_REGEX =
	/\b(?:worth\s+|weight(?:ed)?\s*[:=-]?\s*)?(\d{1,3}(?:\.\d{1,2})?)\s*(?:%|percent\b)/i;

const TERM_YEAR_REGEX = /\b(spring|summer|fall|autumn|winter)\s+(20\d{2})\b/i;
const HEADER_YEAR_REGEX = /\b(20[2-3]\d)\b/;

const ASSESSMENT_EXAM_REGEX =
	/\b(midterm|final\s+exam|exams?|tests?|prelims?)\b/i;
const ASSESSMENT_FINAL_STANDALONE_REGEX =
	/\bfinal\b(?!\s+(?:draft|paper|project|report|presentation|submission|essay|portfolio|version|grade|week|day|copy|class)\b)/i;
const ASSESSMENT_LAB_REGEX =
	/\b(lab\s+report|laboratory|practicum|experiment|wet\s+lab|labs?)\b/i;
const ASSESSMENT_QUIZ_REGEX =
	/\b(syllabus\s+quiz|pop\s+quiz|reading\s+check|quizzes?|quiz)\b/i;
const ASSESSMENT_PROJECT_REGEX =
	/\b(project|capstone|presentation|term\s+paper|research\s+paper|paper|essay|proposal|deliverable|poster|demo|milestone|assignment|homework|hw|problem\s+set|pset|report|worksheet|draft|reflection|case\s+study|portfolio|submission)\b/i;

const NOISE_LINE_REGEX =
	/\b(office\s+hours?|academic\s+integrity|plagiarism|disability|accommodations?|title\s+ix|equal\s+opportunity|course\s+description|prerequisites?|required\s+text|textbook|copyright|all\s+rights\s+reserved|spring\s+break|fall\s+break|winter\s+break|thanksgiving|labor\s+day|memorial\s+day|mlk\s+day|martin\s+luther|independence\s+day|no\s+class|class\s+canceled|reading\s+day|last\s+day\s+to\s+drop|withdrawal\s+deadline|add\/drop)\b/i;

const GRADING_SECTION_HEADER_REGEX =
	/\b(grading|grade\s+breakdown|evaluation|assessment\s+weights?|course\s+grade|final\s+grade\s+calculation)\b/i;

const SCHEDULE_HEADER_CELL_REGEX =
	/\b(date|week|topic|lecture|reading|assignment|deliverable|due|assessment|weight|exam|activity|notes?)\b/i;

export interface DetectedTermContext {
	year: number;
	term: "spring" | "summer" | "fall" | "winter" | null;
}

interface ParsedDateMatch {
	date: Date;
	matchedText: string;
	hasExplicitYear: boolean;
}

interface GradingWeightLookup {
	byNormalizedLabel: Map<string, number>;
	byType: Map<DeadlineType, number[]>;
}

interface TableColumnMap {
	dateCol: number;
	titleCol: number;
	weightCol: number;
}

function isValidCalendarDate(year: number, month0: number, day: number) {
	if (month0 < 0 || month0 > 11 || day < 1 || day > 31) {
		return false;
	}
	const d = new Date(Date.UTC(year, month0, day));
	return (
		d.getUTCFullYear() === year &&
		d.getUTCMonth() === month0 &&
		d.getUTCDate() === day
	);
}

function extractTimeUtc(line: string): { hour: number; minute: number } {
	const match = TIME_REGEX.exec(line);
	if (!match) {
		return { hour: 23, minute: 59 };
	}

	const word = match[4]?.toLowerCase();
	if (word === "noon") {
		return { hour: 12, minute: 0 };
	}
	if (word === "midnight") {
		return { hour: 23, minute: 59 };
	}

	let hour = Number.parseInt(match[1] ?? "23", 10);
	const minute = Number.parseInt(match[2] ?? "59", 10);
	const meridiem = match[3]?.toLowerCase();

	if (minute < 0 || minute > 59 || hour < 0 || hour > 23) {
		return { hour: 23, minute: 59 };
	}
	if (meridiem === "pm" && hour < 12) {
		hour += 12;
	} else if (meridiem === "am" && hour === 12) {
		hour = 0;
	}

	return { hour, minute };
}

export function detectTermContext(
	text: string,
	now: Date = new Date(),
): DetectedTermContext {
	const termMatch = TERM_YEAR_REGEX.exec(text);
	if (termMatch) {
		const rawTerm = termMatch[1]?.toLowerCase();
		const year = Number.parseInt(termMatch[2] ?? "", 10);
		if (Number.isFinite(year)) {
			const normalizedTerm =
				rawTerm === "autumn"
					? "fall"
					: rawTerm === "spring" ||
							rawTerm === "summer" ||
							rawTerm === "fall" ||
							rawTerm === "winter"
						? rawTerm
						: null;
			return { year, term: normalizedTerm };
		}
	}

	// Scan only the opening ~1200 characters for a standalone syllabus year
	const headYearMatch = HEADER_YEAR_REGEX.exec(text.slice(0, 1200));
	if (headYearMatch) {
		const year = Number.parseInt(headYearMatch[1] ?? "", 10);
		if (Number.isFinite(year)) {
			return { year, term: null };
		}
	}

	return { year: now.getUTCFullYear(), term: null };
}

function inferYear(
	month0: number,
	day: number,
	termContext: DetectedTermContext,
	now: Date,
): number {
	if (termContext.term === "fall" && month0 <= 2) {
		return termContext.year + 1;
	}
	if (termContext.term !== null) {
		return termContext.year;
	}

	const candidate = new Date(
		Date.UTC(termContext.year, month0, day, 23, 59, 0, 0),
	);
	const sixMonthsAgo = now.getTime() - 180 * 24 * 60 * 60 * 1000;
	if (candidate.getTime() < sixMonthsAgo) {
		return termContext.year + 1;
	}
	return termContext.year;
}

function normalizeYear(raw: string | undefined): number | null {
	if (!raw) return null;
	const parsed = Number.parseInt(raw, 10);
	if (!Number.isFinite(parsed)) return null;
	if (raw.length === 2) {
		return 2000 + parsed;
	}
	if (parsed >= 2000 && parsed <= 2100) {
		return parsed;
	}
	return null;
}

export function parseDateFromLine(
	line: string,
	termContext: DetectedTermContext,
	now: Date = new Date(),
): ParsedDateMatch | null {
	const { hour, minute } = extractTimeUtc(line);

	// 1. Relative days (e.g., "due in 7 days")
	const relMatch = RELATIVE_DAYS_REGEX.exec(line);
	if (relMatch) {
		const daysAhead = Number.parseInt(relMatch[1] ?? "", 10);
		if (Number.isFinite(daysAhead) && daysAhead >= 0 && daysAhead <= 365) {
			const date = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
			date.setUTCHours(hour, minute, 0, 0);
			return {
				date,
				matchedText: relMatch[0],
				hasExplicitYear: true,
			};
		}
	}

	// 2. ISO date (YYYY-MM-DD)
	const isoMatch = ISO_DATE_REGEX.exec(line);
	if (isoMatch) {
		const year = Number.parseInt(isoMatch[1] ?? "", 10);
		const month0 = Number.parseInt(isoMatch[2] ?? "", 10) - 1;
		const day = Number.parseInt(isoMatch[3] ?? "", 10);
		if (isValidCalendarDate(year, month0, day)) {
			return {
				date: new Date(Date.UTC(year, month0, day, hour, minute, 0, 0)),
				matchedText: isoMatch[0],
				hasExplicitYear: true,
			};
		}
	}

	// 3. Month Day[, Year] (e.g., "Oct 15", "October 15th, 2026")
	const mdyMatch = MONTH_DAY_YEAR_REGEX.exec(line);
	if (mdyMatch) {
		const monthKey = (mdyMatch[1] ?? "").toLowerCase();
		const month0 = MONTH_INDEX[monthKey];
		const day = Number.parseInt(mdyMatch[2] ?? "", 10);
		const explicitYear = normalizeYear(mdyMatch[3]);
		if (month0 !== undefined) {
			const year = explicitYear ?? inferYear(month0, day, termContext, now);
			if (isValidCalendarDate(year, month0, day)) {
				return {
					date: new Date(Date.UTC(year, month0, day, hour, minute, 0, 0)),
					matchedText: mdyMatch[0],
					hasExplicitYear: explicitYear !== null,
				};
			}
		}
	}

	// 4. Day Month [Year] (e.g., "15 Oct 2026")
	const dmyMatch = DAY_MONTH_YEAR_REGEX.exec(line);
	if (dmyMatch) {
		const day = Number.parseInt(dmyMatch[1] ?? "", 10);
		const monthKey = (dmyMatch[2] ?? "").toLowerCase();
		const month0 = MONTH_INDEX[monthKey];
		const explicitYear = normalizeYear(dmyMatch[3]);
		if (month0 !== undefined) {
			const year = explicitYear ?? inferYear(month0, day, termContext, now);
			if (isValidCalendarDate(year, month0, day)) {
				return {
					date: new Date(Date.UTC(year, month0, day, hour, minute, 0, 0)),
					matchedText: dmyMatch[0],
					hasExplicitYear: explicitYear !== null,
				};
			}
		}
	}

	// 5. Numeric MM/DD[/YYYY] or MM-DD-YYYY
	const slashMatch = SLASH_DATE_REGEX.exec(line);
	if (slashMatch) {
		const month0 = Number.parseInt(slashMatch[1] ?? "", 10) - 1;
		const day = Number.parseInt(slashMatch[2] ?? "", 10);
		const explicitYear = normalizeYear(slashMatch[3]);
		const year = explicitYear ?? inferYear(month0, day, termContext, now);
		if (isValidCalendarDate(year, month0, day)) {
			return {
				date: new Date(Date.UTC(year, month0, day, hour, minute, 0, 0)),
				matchedText: slashMatch[0],
				hasExplicitYear: explicitYear !== null,
			};
		}
	}

	return null;
}

export function parseWeightFromText(text: string): number | null {
	const match = PERCENT_WEIGHT_REGEX.exec(text);
	if (!match) return null;
	const value = Number.parseFloat(match[1] ?? "");
	if (!Number.isFinite(value) || value < 0 || value > 100) {
		return null;
	}
	return Math.round(value * 100) / 100;
}

export function classifyDeadlineType(text: string): DeadlineType | null {
	if (ASSESSMENT_LAB_REGEX.test(text)) {
		return "lab";
	}
	if (ASSESSMENT_QUIZ_REGEX.test(text)) {
		return "quiz";
	}
	if (
		ASSESSMENT_EXAM_REGEX.test(text) ||
		ASSESSMENT_FINAL_STANDALONE_REGEX.test(text)
	) {
		return "exam";
	}
	if (ASSESSMENT_PROJECT_REGEX.test(text)) {
		return "project";
	}
	return null;
}

function normalizeLabelForLookup(label: string): string {
	return label
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
}

function buildGradingWeightLookup(
	lines: readonly PdfLayoutLine[],
): GradingWeightLookup {
	const byNormalizedLabel = new Map<string, number>();
	const byType = new Map<DeadlineType, number[]>();
	let inGradingSection = false;
	let sectionCountdown = 0;

	for (const line of lines) {
		const joined = line.cells.join(" ");
		if (GRADING_SECTION_HEADER_REGEX.test(joined) && joined.length < 80) {
			inGradingSection = true;
			sectionCountdown = 18;
			continue;
		}
		if (inGradingSection) {
			sectionCountdown -= 1;
			if (sectionCountdown <= 0) {
				inGradingSection = false;
			}
		}

		// Only collect weight lookup rows from grading sections OR compact "Label: 20%" rows without dates.
		const weight = parseWeightFromText(joined);
		if (weight === null || weight <= 0) continue;
		const hasDate =
			ISO_DATE_REGEX.test(joined) ||
			MONTH_DAY_YEAR_REGEX.test(joined) ||
			DAY_MONTH_YEAR_REGEX.test(joined) ||
			SLASH_DATE_REGEX.test(joined) ||
			RELATIVE_DAYS_REGEX.test(joined);
		if (hasDate && !inGradingSection) continue;
		if (!inGradingSection && !/[:\-–—\t]/.test(line.text)) continue;

		const labelRaw = joined
			.replace(PERCENT_WEIGHT_REGEX, "")
			.replace(/\b(of\s+(?:the\s+)?(?:final\s+)?grade|each)\b/gi, "")
			.replace(/^[\s•*\-–—\d.)]+/, "")
			.replace(/[\s:\-–—]+$/, "")
			.trim();
		const type = classifyDeadlineType(labelRaw);
		if (!type) continue;

		const norm = normalizeLabelForLookup(labelRaw);
		if (
			norm.length >= 3 &&
			!byNormalizedLabel.has(norm) &&
			byNormalizedLabel.size < 100
		) {
			byNormalizedLabel.set(norm, weight);
		}
		const bucket = byType.get(type) ?? [];
		if (bucket.length < 100) {
			bucket.push(weight);
			byType.set(type, bucket);
		}
	}

	return { byNormalizedLabel, byType };
}

function lookupWeightFromGradingTable(
	title: string,
	type: DeadlineType,
	lookup: GradingWeightLookup,
): number {
	const normTitle = normalizeLabelForLookup(title);
	const exact = lookup.byNormalizedLabel.get(normTitle);
	if (exact !== undefined) {
		return exact;
	}

	// Partial match when grading row says e.g. "Final Exam" and schedule says "Final Exam (Cumulative)"
	for (const [label, weight] of lookup.byNormalizedLabel.entries()) {
		if (label.length >= 5 && normTitle.includes(label)) {
			return weight;
		}
	}

	// Singular final/midterm lookup fallback when that type has a single unambiguous entry
	const isSingularFinal = /\bfinal\b/i.test(title) && type === "exam";
	if (isSingularFinal) {
		const finalWeight = lookup.byNormalizedLabel.get("final exam");
		if (finalWeight !== undefined) {
			return finalWeight;
		}
	}

	return 0;
}

function detectTableHeaderColumns(
	cells: readonly string[],
): TableColumnMap | null {
	if (cells.length < 2) return null;
	const headerMatches = cells.filter((cell) =>
		SCHEDULE_HEADER_CELL_REGEX.test(cell),
	).length;
	if (headerMatches < 2) return null;

	let dateCol = -1;
	let titleCol = -1;
	let weightCol = -1;

	cells.forEach((cell, idx) => {
		const lower = cell.toLowerCase();
		if (dateCol === -1 && /\b(date|due)\b/.test(lower)) {
			dateCol = idx;
		} else if (weightCol === -1 && /\b(weight|%|percent|grade)\b/.test(lower)) {
			weightCol = idx;
		} else if (
			titleCol === -1 &&
			/\b(assignment|deliverable|assessment|exams?|labs?|work|task)\b/.test(
				lower,
			)
		) {
			titleCol = idx;
		}
	});

	if (titleCol === -1) {
		titleCol = cells.findIndex(
			(cell, idx) =>
				idx !== dateCol &&
				idx !== weightCol &&
				/\b(topic|title|description|event|activity)\b/i.test(cell),
		);
	}

	return { dateCol, titleCol, weightCol };
}

export function cleanDeadlineTitle(
	raw: string,
	matchedDateText: string,
): string {
	let title = raw;
	if (matchedDateText) {
		title = title.replace(matchedDateText, " ");
	}
	title = title
		.replace(TIME_REGEX, " ")
		.replace(PERCENT_WEIGHT_REGEX, " ")
		.replace(RELATIVE_DAYS_REGEX, " ")
		.replace(/\(\s*\d+(?:\.\d+)?\s*(?:pts?|points?)\s*\)/gi, " ")
		.replace(/\b\d+(?:\.\d+)?\s*(?:pts?|points?)\b/gi, " ")
		.replace(
			/\b(worth|of\s+(?:the\s+)?(?:final\s+)?grade|of\s+total\s+grade|is\s+due|due\s+on|due\s+by|due|on|by|at|submitted\s+via\s+\w+)\b/gi,
			" ",
		)
		.replace(/\bweek\s+\d+\b/gi, " ")
		.replace(/\b(?:mon|tue|wed|thu|fri|sat|sun)(?:day)?\b[,.]?/gi, " ")
		.replace(/\(\s*\)/g, " ")
		.replace(/^[\s•*\-–—:|.,;()]+/, "")
		.replace(/[\s•*\-–—:|.,;()]+$/, "")
		.replace(/\s+/g, " ")
		.trim();

	return title.slice(0, 200);
}

export function parseDeadlinesFromPdfLayout(
	layout: Pick<PdfLayout, "lines" | "text">,
	now: Date = new Date(),
): DeadlineDraft[] {
	const termContext = detectTermContext(layout.text, now);
	const weightLookup = buildGradingWeightLookup(layout.lines);

	const candidates: DeadlineDraft[] = [];
	const seen = new Set<string>();
	let activeColumns: TableColumnMap | null = null;

	for (const line of layout.lines) {
		const joined = line.cells.join(" ").trim();
		if (joined.length < 4) continue;

		// Check for a schedule table header row (pdfplumber-style column mapping)
		const maybeHeader = detectTableHeaderColumns(line.cells);
		if (maybeHeader) {
			activeColumns = maybeHeader;
			continue;
		}

		if (NOISE_LINE_REGEX.test(joined)) {
			continue;
		}

		// Try date from mapped date column first, then across the whole row.
		let dateMatch: ParsedDateMatch | null = null;
		if (
			activeColumns &&
			activeColumns.dateCol >= 0 &&
			activeColumns.dateCol < line.cells.length
		) {
			dateMatch = parseDateFromLine(
				line.cells[activeColumns.dateCol] ?? "",
				termContext,
				now,
			);
		}
		if (!dateMatch) {
			dateMatch = parseDateFromLine(joined, termContext, now);
		}
		if (!dateMatch) continue;

		// Pick the best title source cell.
		let titleSource = joined;
		if (
			activeColumns &&
			activeColumns.titleCol >= 0 &&
			activeColumns.titleCol < line.cells.length
		) {
			const mappedCell = (line.cells[activeColumns.titleCol] ?? "").trim();
			if (mappedCell.length >= 3 && classifyDeadlineType(mappedCell)) {
				titleSource = mappedCell;
			}
		} else if (line.cells.length >= 2) {
			const assessmentCell = line.cells.find(
				(cell) => classifyDeadlineType(cell) !== null,
			);
			if (assessmentCell) {
				titleSource = assessmentCell;
			}
		}

		const type =
			classifyDeadlineType(titleSource) ?? classifyDeadlineType(joined);
		if (!type) {
			continue;
		}

		const title = cleanDeadlineTitle(titleSource, dateMatch.matchedText);
		if (title.length < 3) {
			continue;
		}

		let weightPct: number | null = null;
		if (
			activeColumns &&
			activeColumns.weightCol >= 0 &&
			activeColumns.weightCol < line.cells.length
		) {
			weightPct = parseWeightFromText(
				line.cells[activeColumns.weightCol] ?? "",
			);
		}
		if (weightPct === null) {
			weightPct = parseWeightFromText(joined);
		}
		if (weightPct === null) {
			weightPct = lookupWeightFromGradingTable(title, type, weightLookup);
		}

		const dateDayKey = dateMatch.date.toISOString().slice(0, 10);
		const dedupeKey = `${normalizeLabelForLookup(title)}|${dateDayKey}`;
		if (seen.has(dedupeKey)) {
			continue;
		}
		seen.add(dedupeKey);

		candidates.push({
			title,
			type,
			dueAt: dateMatch.date.toISOString(),
			weightPct: Math.min(100, Math.max(0, weightPct)),
		});
	}

	candidates.sort(
		(a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
	);

	const capped = candidates.slice(0, MAX_EXTRACTED_ITEMS);
	return extractionResultSchema.parse({ items: capped }).items;
}

export function parseDeadlinesFromSyllabusText(
	syllabusText: string,
	now: Date = new Date(),
): DeadlineDraft[] {
	const lines: PdfLayoutLine[] = syllabusText
		.split(/\r?\n/)
		.map((raw, idx) => {
			const cells = raw
				.split("\t")
				.map((cell) => cell.replace(/\s+/g, " ").trim())
				.filter((cell) => cell.length > 0);
			return {
				page: 1,
				y: 1000 - idx,
				cells,
				text: cells.join(" \t "),
			};
		})
		.filter((line) => line.cells.length > 0);

	return parseDeadlinesFromPdfLayout({ lines, text: syllabusText }, now);
}
