import "server-only";
import { extractText } from "unpdf";
import {
	MAX_PDF_TEXT_CHARS,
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

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
	verifyPdfBytes(bytes);
	const result = await extractText(new Uint8Array(bytes), {
		mergePages: true,
	});
	return sanitizePdfText(result.text);
}
