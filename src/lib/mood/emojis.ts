import { z } from "zod";

export interface MoodEmojiOption {
	emoji: string;
	label: string;
}

export const MOOD_EMOJI_OPTIONS = [
	{ emoji: "🎧", label: "vibing" },
	{ emoji: "💀", label: "dead inside" },
	{ emoji: "😭", label: "crying" },
	{ emoji: "🔥", label: "locked in" },
	{ emoji: "☕", label: "caffeinated" },
	{ emoji: "🫠", label: "melting" },
	{ emoji: "😎", label: "chilling" },
	{ emoji: "📚", label: "cramming" },
	{ emoji: "⚡", label: "wired" },
	{ emoji: "😴", label: "sleepy" },
	{ emoji: "🖤", label: "emo" },
	{ emoji: "🎸", label: "rocking" },
	{ emoji: "✨", label: "thriving" },
	{ emoji: "🫡", label: "surviving" },
	{ emoji: "🥀", label: "doomed" },
	{ emoji: "😤", label: "stressed" },
	{ emoji: "🧠", label: "big brain" },
	{ emoji: "🍕", label: "snacking" },
	{ emoji: "🎮", label: "afk" },
	{ emoji: "🌙", label: "nocturnal" },
] as const satisfies readonly MoodEmojiOption[];

export const ALLOWED_MOOD_EMOJIS = MOOD_EMOJI_OPTIONS.map(
	(option) => option.emoji,
) as [string, ...string[]];

const ALLOWED_MOOD_EMOJI_MAP = new Map<string, MoodEmojiOption>(
	MOOD_EMOJI_OPTIONS.map((option) => [option.emoji, option]),
);

export const moodEmojiSchema = z
	.string()
	.refine(
		(value) => ALLOWED_MOOD_EMOJI_MAP.has(value),
		"Mood emoji must be one of the supported presets.",
	);

export const updateProfileMoodSchema = z.strictObject({
	moodEmoji: moodEmojiSchema.nullable(),
});

export type UpdateProfileMoodInput = z.infer<typeof updateProfileMoodSchema>;

export function getMoodEmojiMeta(
	emoji: string | null | undefined,
): MoodEmojiOption | null {
	if (!emoji) {
		return null;
	}
	return ALLOWED_MOOD_EMOJI_MAP.get(emoji) ?? null;
}

export function resolveMoodEmoji(raw: unknown): string | null {
	if (typeof raw !== "string") {
		return null;
	}
	return ALLOWED_MOOD_EMOJI_MAP.has(raw) ? raw : null;
}
