import "server-only";
import type { DeadlineDTO } from "@/lib/deadlines/validation";

const CRLF = "\r\n";
const MAX_LINE_OCTETS = 75;
const DEFAULT_EVENT_DURATION_MS = 60 * 60 * 1000;

export const CALENDAR_HEADERS = [
	"BEGIN:VCALENDAR",
	"VERSION:2.0",
	"PRODID:-//DuePod//Deadlines//EN",
	"CALSCALE:GREGORIAN",
	"METHOD:PUBLISH",
	"X-WR-CALNAME:DuePod Deadlines",
] as const;

export interface SerializeCalendarOptions {
	dtstamp?: Date;
	refreshIntervalHours?: number;
}

/**
 * Strips raw CR and C0/DEL control characters (preserving LF so callers can escape it to \n),
 * then escapes RFC 5545 TEXT characters in a single pass.
 */
export function escapeIcsText(raw: string): string {
	const normalized = raw.replaceAll("\r\n", "\n").replaceAll("\r", "");
	let cleaned = "";
	for (const char of normalized) {
		const codePoint = char.codePointAt(0);
		if (codePoint === undefined) {
			continue;
		}
		if (
			codePoint === 0x0a || // LF (escaped below to literal \n)
			(codePoint >= 0x20 &&
				codePoint !== 0x7f &&
				codePoint !== 0x85 &&
				codePoint !== 0x2028 &&
				codePoint !== 0x2029)
		) {
			cleaned += char;
		}
	}

	return cleaned
		.replaceAll("\\", "\\\\")
		.replaceAll(";", "\\;")
		.replaceAll(",", "\\,")
		.replaceAll("\n", "\\n");
}

/**
 * Folds a single RFC 5545 content line at 75 UTF-8 octets using CRLF + single space,
 * without ever splitting a multi-byte UTF-8 character or surrogate pair.
 */
export function foldIcsLine(line: string): string {
	if (Buffer.byteLength(line, "utf8") <= MAX_LINE_OCTETS) {
		return line;
	}

	const parts: string[] = [];
	let current = "";
	let currentBytes = 0;

	for (const char of line) {
		const charBytes = Buffer.byteLength(char, "utf8");
		const limit = parts.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
		if (currentBytes + charBytes > limit && current.length > 0) {
			parts.push(current);
			current = char;
			currentBytes = charBytes;
		} else {
			current += char;
			currentBytes += charBytes;
		}
	}

	if (current.length > 0) {
		parts.push(current);
	}

	return parts.join(`${CRLF} `);
}

export function formatUtcTimestamp(input: Date | string): string {
	const date = input instanceof Date ? input : new Date(input);
	const ms = date.getTime();
	if (!Number.isFinite(ms)) {
		throw new Error("Invalid timestamp for ICS export.");
	}
	const iso = date.toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
	return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

function buildRawSummary(deadline: DeadlineDTO): string {
	const courseCode = deadline.courseCode.trim();
	return courseCode ? `[${courseCode}] ${deadline.title}` : deadline.title;
}

function buildRawDescription(deadline: DeadlineDTO): string {
	const lines: string[] = [];
	const courseCode = deadline.courseCode.trim();
	if (courseCode) {
		lines.push(`Course: ${courseCode}`);
	}
	lines.push(`Type: ${deadline.type}`);
	lines.push(`Weight: ${Math.round(deadline.weightPct * 10) / 10}%`);
	lines.push(`Status: ${deadline.status}`);
	return lines.join("\n");
}

function sanitizeUidId(id: string): string {
	return id.replace(/[^a-zA-Z0-9-]/g, "");
}

function compareDeadlinesDeterministically(
	a: DeadlineDTO,
	b: DeadlineDTO,
): number {
	const aTime = new Date(a.dueAt).getTime();
	const bTime = new Date(b.dueAt).getTime();
	if (aTime !== bTime) {
		return aTime - bTime;
	}
	return a.id.localeCompare(b.id);
}

export function serializeDeadlinesToIcs(
	deadlines: readonly DeadlineDTO[],
	options: SerializeCalendarOptions = {},
): string {
	const dtstamp = formatUtcTimestamp(options.dtstamp ?? new Date());
	const sorted = [...deadlines].sort(compareDeadlinesDeterministically);
	const lines: string[] = [...CALENDAR_HEADERS];
	if (
		options.refreshIntervalHours &&
		Number.isInteger(options.refreshIntervalHours) &&
		options.refreshIntervalHours > 0
	) {
		lines.push(
			`REFRESH-INTERVAL;VALUE=DURATION:PT${options.refreshIntervalHours}H`,
			`X-PUBLISHED-TTL:PT${options.refreshIntervalHours}H`,
		);
	}

	for (const deadline of sorted) {
		const startDate = new Date(deadline.dueAt);
		if (!Number.isFinite(startDate.getTime())) {
			continue;
		}
		const endDate = new Date(startDate.getTime() + DEFAULT_EVENT_DURATION_MS);
		const rawSummary = buildRawSummary(deadline);
		const rawDescription = buildRawDescription(deadline);
		const rawAlarmDescription = `Due in 24 hours: ${rawSummary}`;
		const uid = `deadline-${sanitizeUidId(deadline.id)}@duepod.app`;

		lines.push(
			"BEGIN:VEVENT",
			`UID:${uid}`,
			`DTSTAMP:${dtstamp}`,
			`DTSTART:${formatUtcTimestamp(startDate)}`,
			`DTEND:${formatUtcTimestamp(endDate)}`,
			"STATUS:CONFIRMED",
			`SUMMARY:${escapeIcsText(rawSummary)}`,
			`DESCRIPTION:${escapeIcsText(rawDescription)}`,
			"BEGIN:VALARM",
			"ACTION:DISPLAY",
			"TRIGGER:-P1D",
			`DESCRIPTION:${escapeIcsText(rawAlarmDescription)}`,
			"END:VALARM",
			"END:VEVENT",
		);
	}

	lines.push("END:VCALENDAR");
	return `${lines.map(foldIcsLine).join(CRLF)}${CRLF}`;
}
