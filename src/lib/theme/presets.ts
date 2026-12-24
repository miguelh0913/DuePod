import { z } from "zod";

export const THEME_PRESET_IDS = [
	"emo-dark",
	"neon-lime",
	"hot-magenta",
] as const;

export const themePresetSchema = z.enum(THEME_PRESET_IDS);

export const updateThemeSchema = z.strictObject({
	preset: themePresetSchema,
	scanlines: z.boolean(),
});

export type ThemePreset = z.infer<typeof themePresetSchema>;
export type ThemeConfig = z.infer<typeof updateThemeSchema>;

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
	preset: "emo-dark",
	scanlines: true,
};

export interface ThemePresetMeta {
	id: ThemePreset;
	label: string;
	shortLabel: string;
}

export const THEME_PRESETS: readonly ThemePresetMeta[] = [
	{ id: "emo-dark", label: "Emo Dark", shortLabel: "EMO" },
	{ id: "neon-lime", label: "Neon Lime", shortLabel: "LIME" },
	{ id: "hot-magenta", label: "Hot Magenta", shortLabel: "PINK" },
];

export function resolveThemeConfig(raw: unknown): ThemeConfig {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		return { ...DEFAULT_THEME_CONFIG };
	}

	const record = raw as { preset?: unknown; scanlines?: unknown };
	const parsedPreset = themePresetSchema.safeParse(record.preset);
	const preset = parsedPreset.success
		? parsedPreset.data
		: DEFAULT_THEME_CONFIG.preset;
	const scanlines =
		typeof record.scanlines === "boolean"
			? record.scanlines
			: DEFAULT_THEME_CONFIG.scanlines;

	return { preset, scanlines };
}
