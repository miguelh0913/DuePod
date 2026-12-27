import { MAX_TRACK_SIZE_BYTES } from "./validation";

export class InvalidMp3Error extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InvalidMp3Error";
	}
}

/**
 * Accepts MP3 files starting with either:
 * - An ID3v2 header ("ID3" with valid version bytes < 0xFF and synchsafe size bytes < 0x80)
 * - Or a valid MPEG Audio Layer III frame sync (11 set bits, valid version/layer/bitrate/sample-rate)
 */
export function hasMp3Signature(bytes: Uint8Array): boolean {
	if (bytes.byteLength < 4) {
		return false;
	}

	// ID3v2 header: "ID3" (0x49 0x44 0x33), major/minor version != 0xFF, synchsafe size bytes MSB == 0
	if (
		bytes.byteLength >= 10 &&
		bytes[0] === 0x49 &&
		bytes[1] === 0x44 &&
		bytes[2] === 0x33 &&
		bytes[3] !== 0xff &&
		bytes[4] !== 0xff &&
		((bytes[6] ?? 0x80) & 0x80) === 0 &&
		((bytes[7] ?? 0x80) & 0x80) === 0 &&
		((bytes[8] ?? 0x80) & 0x80) === 0 &&
		((bytes[9] ?? 0x80) & 0x80) === 0
	) {
		return true;
	}

	// Scan the opening bytes (up to 4 KB) for a valid MPEG Audio Layer III frame header
	const scanLimit = Math.min(bytes.byteLength - 3, 4096);
	for (let i = 0; i < scanLimit; i += 1) {
		const b0 = bytes[i] ?? 0;
		const b1 = bytes[i + 1] ?? 0;
		const b2 = bytes[i + 2] ?? 0;
		if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) {
			continue;
		}
		const versionBits = (b1 >> 3) & 0x03; // 01 = reserved
		const layerBits = (b1 >> 1) & 0x03; // 01 = Layer III
		const bitrateIndex = (b2 >> 4) & 0x0f; // 1111 = bad
		const sampleRateIndex = (b2 >> 2) & 0x03; // 11 = reserved
		if (
			versionBits !== 0x01 &&
			layerBits === 0x01 &&
			bitrateIndex !== 0x0f &&
			sampleRateIndex !== 0x03
		) {
			return true;
		}
	}

	return false;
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
