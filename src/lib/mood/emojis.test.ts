import { describe, expect, it } from "vitest";
import {
	getMoodEmojiMeta,
	MOOD_EMOJI_OPTIONS,
	resolveMoodEmoji,
	updateProfileMoodSchema,
} from "./emojis";

describe("mood emojis", () => {
	it("accepts allowlisted emojis and null to clear", () => {
		for (const option of MOOD_EMOJI_OPTIONS) {
			expect(
				updateProfileMoodSchema.safeParse({ moodEmoji: option.emoji }).success,
			).toBe(true);
		}
		expect(updateProfileMoodSchema.safeParse({ moodEmoji: null }).success).toBe(
			true,
		);
	});

	it("rejects arbitrary strings, HTML injection, unknown emojis, and extra fields", () => {
		const invalid = [
			{ moodEmoji: "<script>alert(1)</script>" },
			{ moodEmoji: "🚀" },
			{ moodEmoji: "" },
			{ moodEmoji: "🎧", extra: true },
			{},
		];
		for (const body of invalid) {
			expect(updateProfileMoodSchema.safeParse(body).success).toBe(false);
		}
	});

	it("resolves metadata safely for valid and invalid values", () => {
		expect(getMoodEmojiMeta("🎧")).toEqual({ emoji: "🎧", label: "vibing" });
		expect(getMoodEmojiMeta("🚀")).toBeNull();
		expect(getMoodEmojiMeta(null)).toBeNull();
		expect(resolveMoodEmoji("💀")).toBe("💀");
		expect(resolveMoodEmoji("invalid")).toBeNull();
		expect(resolveMoodEmoji(123)).toBeNull();
	});
});
