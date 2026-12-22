import { describe, expect, it } from "vitest";
import {
	hasPdfMagicBytes,
	hasSufficientPdfText,
	InvalidPdfError,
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
});
