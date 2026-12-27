import { z } from "zod";

export const THEME_PRESET_IDS = [
	"aero-glass",
	"neon-lime",
	"hot-magenta",
	"emo-dark",
] as const;

export const themePresetSchema = z.enum(THEME_PRESET_IDS);

export const updateThemeSchema = z.strictObject({
	preset: themePresetSchema,
	scanlines: z.boolean(),
});

export type ThemePreset = z.infer<typeof themePresetSchema>;
export type ThemeConfig = z.infer<typeof updateThemeSchema>;

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
	preset: "aero-glass",
	scanlines: false,
};

export interface ThemePresetMeta {
	id: ThemePreset;
	label: string;
	shortLabel: string;
}

export const THEME_PRESETS: readonly ThemePresetMeta[] = [
	{ id: "aero-glass", label: "Aero Glass", shortLabel: "AERO" },
	{ id: "neon-lime", label: "Neon Lime", shortLabel: "MINT" },
	{ id: "hot-magenta", label: "Hot Magenta", shortLabel: "ROSE" },
	{ id: "emo-dark", label: "Emo Dark", shortLabel: "NIGHT" },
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
