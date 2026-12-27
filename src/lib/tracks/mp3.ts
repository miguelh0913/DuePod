import { MAX_TRACK_SIZE_BYTES } from "./validation";

export class InvalidMp3Error extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InvalidMp3Error";
	}
}

/**
 * If bytes start with a valid ID3v2 header, returns the total header+tag byte offset
 * where audio frames begin (10 + synchsafe tag size, +10 if footer flag set).
 * Returns null if no valid ID3v2 header is present.
 */
export function getId3v2AudioOffset(bytes: Uint8Array): number | null {
	if (bytes.byteLength < 10) {
		return null;
	}
	if (
		bytes[0] !== 0x49 ||
		bytes[1] !== 0x44 ||
		bytes[2] !== 0x33 ||
		bytes[3] === 0xff ||
		bytes[4] === 0xff
	) {
		return null;
	}
	const s0 = bytes[6] ?? 0x80;
	const s1 = bytes[7] ?? 0x80;
	const s2 = bytes[8] ?? 0x80;
	const s3 = bytes[9] ?? 0x80;
	if (
		(s0 & 0x80) !== 0 ||
		(s1 & 0x80) !== 0 ||
		(s2 & 0x80) !== 0 ||
		(s3 & 0x80) !== 0
	) {
		return null;
	}
	const tagSize = (s0 << 21) | (s1 << 14) | (s2 << 7) | s3;
	const hasFooter = ((bytes[5] ?? 0) & 0x10) !== 0;
	return 10 + tagSize + (hasFooter ? 10 : 0);
}

/**
 * Scans up to 4 KB for a valid MPEG Audio Layer III frame sync header.
 */
export function hasMpegLayer3FrameSync(
	bytes: Uint8Array,
	startOffset = 0,
): boolean {
	if (bytes.byteLength - startOffset < 4) {
		return false;
	}
	const scanLimit = Math.min(bytes.byteLength - 3, startOffset + 4096);
	for (let i = Math.max(0, startOffset); i < scanLimit; i += 1) {
		const b0 = bytes[i] ?? 0;
		const b1 = bytes[i + 1] ?? 0;
		const b2 = bytes[i + 2] ?? 0;
		if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) {
			continue;
		}
		const versionBits = (b1 >> 3) & 0x03; // 01 = reserved
		const layerBits = (b1 >> 1) & 0x03; // 01 = Layer III
		const bitrateIndex = (b2 >> 4) & 0x0f; // 1111 = bad, 0000 = free
		const sampleRateIndex = (b2 >> 2) & 0x03; // 11 = reserved
		if (
			versionBits !== 0x01 &&
			layerBits === 0x01 &&
			bitrateIndex !== 0x0f &&
			bitrateIndex !== 0x00 &&
			sampleRateIndex !== 0x03
		) {
			return true;
		}
	}
	return false;
}

/**
 * Validates that an MP3 buffer contains a real MPEG Audio Layer III frame sync,
 * skipping over any valid ID3v2 header/tag (so fake "ID3" + arbitrary data is rejected).
 */
export function hasMp3Signature(bytes: Uint8Array): boolean {
	if (bytes.byteLength < 4) {
		return false;
	}

	const id3Offset = getId3v2AudioOffset(bytes);
	if (id3Offset !== null) {
		return hasMpegLayer3FrameSync(bytes, id3Offset);
	}

	return hasMpegLayer3FrameSync(bytes, 0);
}

export function verifyMp3Bytes(
	bytes: Uint8Array,
	maxBytes: number = MAX_TRACK_SIZE_BYTES,
): void {
	if (bytes.byteLength === 0) {
		throw new InvalidMp3Error("Uploaded MP3 file is empty.");
	}
	if (bytes.byteLength > maxBytes) {
		throw new InvalidMp3Error(
			`Uploaded MP3 exceeds the ${maxBytes}-byte size limit.`,
		);
	}
	if (!hasMp3Signature(bytes)) {
		throw new InvalidMp3Error(
			"Uploaded file is not a valid MP3 audio file (missing ID3 or MPEG Layer III header).",
		);
	}
}
