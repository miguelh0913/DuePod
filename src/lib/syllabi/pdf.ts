import "server-only";
import { extractTextItems, getDocumentProxy } from "unpdf";
import {
	MAX_PDF_LINES,
	MAX_PDF_TEXT_CHARS,
	MAX_SYLLABUS_PAGES,
	MAX_SYLLABUS_SIZE_BYTES,
	MIN_PDF_TEXT_NON_WS_CHARS,
} from "./validation";

const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-

export class InvalidPdfError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InvalidPdfError";
	}
}

export interface PdfTextSpan {
	str: string;
	x: number;
	y: number;
	width: number;
	height: number;
	fontSize?: number;
}

export interface PdfLayoutLine {
	page: number;
	y: number;
	cells: string[];
	text: string;
}

export interface PdfLayout {
	totalPages: number;
	lines: PdfLayoutLine[];
	text: string;
}

export function hasPdfMagicBytes(bytes: Uint8Array): boolean {
	if (bytes.byteLength < PDF_MAGIC_BYTES.length) {
		return false;
	}
	for (let i = 0; i < PDF_MAGIC_BYTES.length; i += 1) {
		if (bytes[i] !== PDF_MAGIC_BYTES[i]) {
			return false;
		}
	}
	return true;
}

export function verifyPdfBytes(
	bytes: Uint8Array,
	maxBytes: number = MAX_SYLLABUS_SIZE_BYTES,
): void {
	if (bytes.byteLength <= 0) {
		throw new InvalidPdfError("Uploaded PDF file is empty.");
	}
	if (bytes.byteLength > maxBytes) {
		throw new InvalidPdfError(
			`Uploaded PDF exceeds the ${maxBytes}-byte size limit.`,
		);
	}
	if (!hasPdfMagicBytes(bytes)) {
		throw new InvalidPdfError("File is not a valid PDF document.");
	}
}

export function sanitizePdfText(
	raw: string,
	maxChars: number = MAX_PDF_TEXT_CHARS,
): string {
	return raw.replaceAll("\0", "").trim().slice(0, maxChars);
}

export function hasSufficientPdfText(text: string): boolean {
	const nonWhitespaceCount = text.replace(/\s+/g, "").length;
	return nonWhitespaceCount >= MIN_PDF_TEXT_NON_WS_CHARS;
}

function median(values: number[]): number {
	if (values.length === 0) return 10;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted[mid] ?? 10;
}

/**
 * Reconstructs visual rows and table columns from raw positional PDF text spans
 * (similar to pdfplumber / PyMuPDF line + table cell grouping).
 */
export function reconstructLinesFromPageSpans(
	pageNumber: number,
	rawSpans: readonly PdfTextSpan[],
): PdfLayoutLine[] {
	const spans = rawSpans
		.map((span) => ({
			...span,
			str: span.str.replaceAll("\0", ""),
		}))
		.filter((span) => span.str.trim().length > 0);

	if (spans.length === 0) {
		return [];
	}

	const heights = spans
		.map((span) => Math.abs(span.fontSize ?? span.height))
		.filter((h) => Number.isFinite(h) && h > 0);
	const typicalHeight = median(heights);
	const yTolerance = Math.max(3, typicalHeight * 0.45);

	// Sort top-to-bottom (descending PDF y coordinate), then left-to-right.
	const sorted = [...spans].sort((a, b) => {
		if (Math.abs(a.y - b.y) > yTolerance) {
			return b.y - a.y;
		}
		return a.x - b.x;
	});

	const rows: Array<{ y: number; items: PdfTextSpan[] }> = [];
	for (const span of sorted) {
		const lastRow = rows[rows.length - 1];
		if (lastRow && Math.abs(lastRow.y - span.y) <= yTolerance) {
			lastRow.items.push(span);
		} else {
			rows.push({ y: span.y, items: [span] });
		}
	}

	const lines: PdfLayoutLine[] = [];
	for (const row of rows) {
		row.items.sort((a, b) => a.x - b.x);

		const cells: string[] = [];
		let currentCell = "";
		let prevEnd = -Infinity;
		let prevSize = typicalHeight;

		for (const item of row.items) {
			const size = Math.max(
				4,
				Math.abs(item.fontSize ?? item.height) || typicalHeight,
			);
			const gap = item.x - prevEnd;
			const columnGapThreshold = Math.max(18, Math.min(prevSize, size) * 1.65);
			const wordGapThreshold = Math.max(1.5, Math.min(prevSize, size) * 0.16);

			if (currentCell.length === 0) {
				currentCell = item.str.trim();
			} else if (gap > columnGapThreshold) {
				if (currentCell.trim().length > 0) {
					cells.push(currentCell.trim());
				}
				currentCell = item.str.trim();
			} else if (gap > wordGapThreshold) {
				const needsSpace =
					!currentCell.endsWith(" ") && !item.str.startsWith(" ");
				currentCell += `${needsSpace ? " " : ""}${item.str}`;
			} else {
				currentCell += item.str;
			}

			const itemWidth =
				Number.isFinite(item.width) && item.width > 0 ? item.width : 0;
			prevEnd = item.x + itemWidth;
			prevSize = size;
		}

		if (currentCell.trim().length > 0) {
			cells.push(currentCell.trim());
		}

		if (cells.length > 0) {
			const normalizedCells = cells.map((c) => c.replace(/\s+/g, " ").trim());
			lines.push({
				page: pageNumber,
				y: row.y,
				cells: normalizedCells,
				text: normalizedCells.join(" \t "),
			});
		}
	}

	return lines;
}

export async function extractPdfLayout(bytes: Uint8Array): Promise<PdfLayout> {
	verifyPdfBytes(bytes);
	const pdf = await getDocumentProxy(new Uint8Array(bytes));
	try {
		if (pdf.numPages > MAX_SYLLABUS_PAGES) {
			throw new InvalidPdfError(
				`PDF exceeds the maximum supported page count (${MAX_SYLLABUS_PAGES} pages).`,
			);
		}

		const totalPages = pdf.numPages;
		const allLines: PdfLayoutLine[] = [];
		let accumulatedChars = 0;

		// Extract page-by-page so we stop allocating immediately once line/char caps are reached.
		for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
			if (
				allLines.length >= MAX_PDF_LINES ||
				accumulatedChars >= MAX_PDF_TEXT_CHARS
			) {
				break;
			}
			const pageResult = await extractTextItems(pdf, { pages: [pageNumber] });
			const pageSpans = pageResult.items[0] ?? [];
			const pageLines = reconstructLinesFromPageSpans(pageNumber, pageSpans);
			for (const line of pageLines) {
				if (
					allLines.length >= MAX_PDF_LINES ||
					accumulatedChars >= MAX_PDF_TEXT_CHARS
				) {
					break;
				}
				allLines.push(line);
				accumulatedChars += line.text.length + 1;
			}
		}

		const rawText = allLines.map((line) => line.text).join("\n");
		return {
			totalPages,
			lines: allLines,
			text: sanitizePdfText(rawText),
		};
	} finally {
		await pdf.loadingTask?.destroy?.();
	}
}

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
	const layout = await extractPdfLayout(bytes);
	return layout.text;
}
