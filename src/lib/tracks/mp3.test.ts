import { describe, expect, it } from "vitest";
import { hasMp3Signature, InvalidMp3Error, verifyMp3Bytes } from "./mp3";

describe("mp3 signature verification", () => {
	it("accepts a valid ID3v2 header followed by an MPEG Layer III frame sync", () => {
		const id3WithFrame = new Uint8Array([
			0x49,
			0x44,
			0x33, // "ID3"
			0x03,
			0x00, // v2.3.0
			0x00, // flags
			0x00,
			0x00,
			0x00,
			0x02, // synchsafe size = 2
			0x00,
			0x00, // 2-byte tag body
			0xff,
			0xfb,
			0x90,
			0x64, // valid MPEG1 Layer III frame sync
		]);
		expect(hasMp3Signature(id3WithFrame)).toBe(true);
		expect(() => verifyMp3Bytes(id3WithFrame)).not.toThrow();
	});

	it("rejects bare ID3v2 header with arbitrary non-MP3 payload", () => {
		const fakeId3 = new Uint8Array([
			0x49,
			0x44,
			0x33, // "ID3"
			0x03,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00, // tag size = 0
			0x3c,
			0x68,
			0x74,
			0x6d,
			0x6c,
			0x3e, // "<html>"
		]);
		expect(hasMp3Signature(fakeId3)).toBe(false);
		expect(() => verifyMp3Bytes(fakeId3)).toThrow(InvalidMp3Error);
	});

	it("accepts a valid MPEG1 Layer III frame sync without ID3 tag", () => {
		// 0xFF 0xFB = sync + MPEG1 + Layer III + no CRC
		// 0x90 = 128kbps + 44.1kHz + no padding
		const frame = new Uint8Array([0xff, 0xfb, 0x90, 0x64, 0x00, 0x00]);
		expect(hasMp3Signature(frame)).toBe(true);
		expect(() => verifyMp3Bytes(frame)).not.toThrow();
	});

	it("rejects empty, oversized, PDF, or random text bytes", () => {
		expect(() => verifyMp3Bytes(new Uint8Array(0))).toThrow(InvalidMp3Error);
		expect(() => verifyMp3Bytes(new Uint8Array(1024), 512)).toThrow(
			InvalidMp3Error,
		);
		const pdf = new TextEncoder().encode("%PDF-1.7\nnot an mp3");
		expect(hasMp3Signature(pdf)).toBe(false);
		expect(() => verifyMp3Bytes(pdf)).toThrow(InvalidMp3Error);
		const garbage = new Uint8Array([0xff, 0xff, 0xff, 0xff]);
		expect(hasMp3Signature(garbage)).toBe(false);
		const truncatedEofFrame = new Uint8Array([0x00, 0xff, 0xfb, 0x90]);
		expect(hasMp3Signature(truncatedEofFrame)).toBe(false);
		const exactEofFrame = new Uint8Array([0x00, 0xff, 0xfb, 0x90, 0x64]);
		expect(hasMp3Signature(exactEofFrame)).toBe(true);
	});
});
