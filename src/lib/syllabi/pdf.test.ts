import { describe, expect, it } from "vitest";
import {
	hasPdfMagicBytes,
	hasSufficientPdfText,
	InvalidPdfError,
	reconstructLinesFromPageSpans,
	sanitizePdfText,
	verifyPdfBytes,
} from "./pdf";

describe("pdf helpers", () => {
	it("checks %PDF- magic bytes strictly", () => {
		expect(hasPdfMagicBytes(new TextEncoder().encode("%PDF-1.7\nbody"))).toBe(
			true,
		);
		expect(hasPdfMagicBytes(new TextEncoder().encode("%PDF"))).toBe(false);
		expect(
			hasPdfMagicBytes(new TextEncoder().encode("<html>nope</html>")),
		).toBe(false);
		expect(hasPdfMagicBytes(new Uint8Array(0))).toBe(false);
	});

	it("throws InvalidPdfError on empty, oversized, or non-PDF bytes", () => {
		expect(() => verifyPdfBytes(new Uint8Array(0))).toThrow(InvalidPdfError);
		expect(() => verifyPdfBytes(new TextEncoder().encode("not a pdf"))).toThrow(
			InvalidPdfError,
		);
		expect(() =>
			verifyPdfBytes(new TextEncoder().encode("%PDF-1.4\n12345"), 8),
		).toThrow(InvalidPdfError);
		expect(() =>
			verifyPdfBytes(new TextEncoder().encode("%PDF-1.4\nhello"), 64),
		).not.toThrow();
	});

	it("sanitizes null bytes, caps length, and checks minimum selectable text", () => {
		expect(sanitizePdfText("hello\u0000world", 8)).toBe("hellowor");
		expect(hasSufficientPdfText("   too short   ")).toBe(false);
		expect(hasSufficientPdfText("Midterm Exam Oct 15 worth 25% of grade")).toBe(
			true,
		);
	});

	it("reconstructs rows and table columns from positional PDF spans", () => {
		const lines = reconstructLinesFromPageSpans(1, [
			{ str: "Oct", x: 50, y: 700, width: 18, height: 10 },
			{ str: "15", x: 72, y: 700, width: 12, height: 10 },
			{ str: "Midterm Exam", x: 200, y: 700, width: 70, height: 10 },
			{ str: "25%", x: 400, y: 700, width: 20, height: 10 },
			{ str: "Nov 1", x: 50, y: 680, width: 30, height: 10 },
			{ str: "Lab 2", x: 200, y: 680, width: 30, height: 10 },
		]);

		expect(lines).toHaveLength(2);
		expect(lines[0]?.cells).toEqual(["Oct 15", "Midterm Exam", "25%"]);
		expect(lines[1]?.cells).toEqual(["Nov 1", "Lab 2"]);
	});
});
