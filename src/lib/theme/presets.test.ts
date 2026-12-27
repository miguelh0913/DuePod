import { describe, expect, it } from "vitest";
import {
	DEFAULT_THEME_CONFIG,
	resolveThemeConfig,
	updateThemeSchema,
} from "./presets";

describe("theme presets", () => {
	it("accepts allowlisted skin presets", () => {
		expect(updateThemeSchema.safeParse({ preset: "aero-glass" }).success).toBe(
			true,
		);
		expect(updateThemeSchema.safeParse({ preset: "emo-dark" }).success).toBe(
			true,
		);
		expect(updateThemeSchema.safeParse({ preset: "neon-lime" }).success).toBe(
			true,
		);
		expect(updateThemeSchema.safeParse({ preset: "hot-magenta" }).success).toBe(
			true,
		);
	});

	it("rejects unknown presets, raw CSS, and extra fields", () => {
		expect(updateThemeSchema.safeParse({}).success).toBe(false);
		expect(updateThemeSchema.safeParse({ preset: "cyber-goth" }).success).toBe(
			false,
		);
		expect(
			updateThemeSchema.safeParse({ preset: "emo-dark", extra: "nope" })
				.success,
		).toBe(false);
	});

	it("resolves corrupt or legacy JSONB values safely to defaults", () => {
		expect(resolveThemeConfig(null)).toEqual(DEFAULT_THEME_CONFIG);
		expect(resolveThemeConfig("emo-dark")).toEqual(DEFAULT_THEME_CONFIG);
		expect(resolveThemeConfig([])).toEqual(DEFAULT_THEME_CONFIG);
		expect(
			resolveThemeConfig({ preset: "neon-lime", scanlines: true }),
		).toEqual({
			preset: "neon-lime",
		});
		expect(resolveThemeConfig({ preset: "invalid" })).toEqual({
			preset: "aero-glass",
		});
	});
});
