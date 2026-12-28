import { z } from "zod";

export const THEME_PRESET_IDS = [
	"aero-glass",
	"neon-lime",
	"hot-magenta",
	"emo-dark",
	"aurora-vista",
	"citrus-breeze",
	"metalheart",
	"cyber-violet",
	"mercury-rose",
	"acid-steel",
	"sunset-prism",
	"lavender-cloud",
] as const;

export const themePresetSchema = z.enum(THEME_PRESET_IDS);

export const updateThemeSchema = z.strictObject({
	preset: themePresetSchema,
});

export type ThemePreset = z.infer<typeof themePresetSchema>;
export type ThemeConfig = z.infer<typeof updateThemeSchema>;
export type ThemeCategory = "aero" | "metalheart" | "glass";

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
	preset: "aero-glass",
};

export interface ThemePresetMeta {
	id: ThemePreset;
	label: string;
	shortLabel: string;
	category: ThemeCategory;
	vibe: string;
	quickPick?: boolean;
}

export const THEME_PRESETS: readonly ThemePresetMeta[] = [
	{
		id: "aero-glass",
		label: "Aero Glass",
		shortLabel: "AERO",
		category: "aero",
		vibe: "Win 7 sky & aqua",
		quickPick: true,
	},
	{
		id: "neon-lime",
		label: "Meadow Mint",
		shortLabel: "MINT",
		category: "aero",
		vibe: "Sunlit eco-mint",
		quickPick: true,
	},
	{
		id: "hot-magenta",
		label: "Pearl Magenta",
		shortLabel: "ROSE",
		category: "glass",
		vibe: "Pearl pink & sky",
		quickPick: true,
	},
	{
		id: "emo-dark",
		label: "Midnight Aero",
		shortLabel: "NIGHT",
		category: "glass",
		vibe: "Vista dark glass",
		quickPick: true,
	},
	{
		id: "aurora-vista",
		label: "Aurora Vista",
		shortLabel: "AURORA",
		category: "aero",
		vibe: "Emerald aurora sky",
	},
	{
		id: "citrus-breeze",
		label: "Citrus Breeze",
		shortLabel: "CITRUS",
		category: "aero",
		vibe: "Amber soda & sky",
	},
	{
		id: "metalheart",
		label: "Metalheart",
		shortLabel: "METAL",
		category: "metalheart",
		vibe: "Liquid chrome steel",
	},
	{
		id: "cyber-violet",
		label: "Chrome Violet",
		shortLabel: "VIOLET",
		category: "metalheart",
		vibe: "Silver & laser violet",
	},
	{
		id: "mercury-rose",
		label: "Mercury Rose",
		shortLabel: "CHROME",
		category: "metalheart",
		vibe: "Platinum & neon rose",
	},
	{
		id: "acid-steel",
		label: "Acid Steel",
		shortLabel: "STEEL",
		category: "metalheart",
		vibe: "Brushed steel & acid",
	},
	{
		id: "sunset-prism",
		label: "Sunset Prism",
		shortLabel: "SUNSET",
		category: "glass",
		vibe: "Coral dusk & prism",
	},
	{
		id: "lavender-cloud",
		label: "Lavender Cloud",
		shortLabel: "DREAM",
		category: "glass",
		vibe: "Opal lilac & ice",
	},
];

export const QUICK_PICK_THEME_PRESETS: readonly ThemePresetMeta[] =
	THEME_PRESETS.filter((preset) => preset.quickPick);

export const THEME_CATEGORY_LABELS: Record<ThemeCategory, string> = {
	aero: "Frutiger Aero",
	metalheart: "Metalheart",
	glass: "Glass & Prism",
};

export function resolveThemeConfig(raw: unknown): ThemeConfig {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		return { ...DEFAULT_THEME_CONFIG };
	}

	const record = raw as { preset?: unknown };
	const parsedPreset = themePresetSchema.safeParse(record.preset);
	const preset = parsedPreset.success
		? parsedPreset.data
		: DEFAULT_THEME_CONFIG.preset;

	return { preset };
}
