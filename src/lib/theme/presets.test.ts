import { describe, expect, it } from "vitest";
import {
	DEFAULT_THEME_CONFIG,
	resolveThemeConfig,
	updateThemeSchema,
} from "./presets";

describe("theme presets", () => {
	it("accepts allowlisted preset with required boolean scanlines", () => {
		expect(
			updateThemeSchema.safeParse({ preset: "emo-dark", scanlines: true })
				.success,
		).toBe(true);
		expect(
			updateThemeSchema.safeParse({ preset: "neon-lime", scanlines: false })
				.success,
		).toBe(true);
		expect(
			updateThemeSchema.safeParse({ preset: "hot-magenta", scanlines: true })
				.success,
		).toBe(true);
	});

	it("rejects missing scanlines, unknown presets, raw CSS, and extra fields", () => {
		expect(updateThemeSchema.safeParse({ preset: "emo-dark" }).success).toBe(
			false,
		);
		expect(updateThemeSchema.safeParse({ scanlines: false }).success).toBe(
			false,
		);
		expect(
			updateThemeSchema.safeParse({ preset: "cyber-goth", scanlines: true })
				.success,
		).toBe(false);
		expect(
			updateThemeSchema.safeParse({
				preset: "emo-dark",
				scanlines: true,
				extra: "nope",
			}).success,
		).toBe(false);
	});

	it("resolves corrupt or legacy JSONB values safely to defaults", () => {
		expect(resolveThemeConfig(null)).toEqual(DEFAULT_THEME_CONFIG);
		expect(resolveThemeConfig("emo-dark")).toEqual(DEFAULT_THEME_CONFIG);
		expect(resolveThemeConfig([])).toEqual(DEFAULT_THEME_CONFIG);
		expect(resolveThemeConfig({ preset: "neon-lime" })).toEqual({
			preset: "neon-lime",
			scanlines: true,
		});
		expect(resolveThemeConfig({ preset: "invalid", scanlines: false })).toEqual(
			{
				preset: "emo-dark",
				scanlines: false,
			},
		);
	});
});
