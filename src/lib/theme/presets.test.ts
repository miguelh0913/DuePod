import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	DEFAULT_THEME_CONFIG,
	QUICK_PICK_THEME_PRESETS,
	resolveThemeConfig,
	THEME_CATEGORY_LABELS,
	THEME_PRESET_IDS,
	THEME_PRESETS,
	updateThemeSchema,
} from "./presets";

describe("theme presets", () => {
	it("accepts every allowlisted skin preset and exposes matching metadata", () => {
		expect(THEME_PRESETS.map((p) => p.id)).toEqual([...THEME_PRESET_IDS]);
		expect(QUICK_PICK_THEME_PRESETS).toHaveLength(4);
		for (const preset of THEME_PRESETS) {
			expect(THEME_CATEGORY_LABELS[preset.category]).toBeTruthy();
		}
		for (const id of THEME_PRESET_IDS) {
			expect(updateThemeSchema.safeParse({ preset: id }).success).toBe(true);
		}
	});

	it("defines matching CSS theme variables and swatch blocks for every preset", () => {
		const css = readFileSync(
			path.join(process.cwd(), "src/app/globals.css"),
			"utf8",
		);
		const extractVars = (id: string): string[] => {
			const match = new RegExp(`^\\[data-theme="${id}"\\]\\s*\\{`, "m").exec(
				css,
			);
			expect(match, `Missing standalone [data-theme="${id}"]`).not.toBeNull();
			const open = css.indexOf("{", match?.index ?? 0);
			const close = css.indexOf("}", open);
			const block = css.slice(open + 1, close);
			return Array.from(
				block.matchAll(/(--dp-[a-z0-9-]+)\s*:/g),
				(m) => m[1] ?? "",
			).sort();
		};
		const baseline = extractVars("aero-glass");
		expect(baseline.length).toBeGreaterThan(20);
		for (const id of THEME_PRESET_IDS) {
			expect(extractVars(id), `CSS variable parity mismatch for ${id}`).toEqual(
				baseline,
			);
			expect(css, `Missing swatch for ${id}`).toContain(
				`.duepod-swatch[data-swatch="${id}"]`,
			);
		}
		const darkOverrideBlocks = Array.from(
			css.matchAll(
				/:is\(\s*(?:\[data-theme="[^"]+"\]\s*,?\s*)+\)\s*(?::is\([^)]+\)|\.win-btn[^\s{]*)/g,
			),
			(m) => m[0],
		);
		expect(darkOverrideBlocks.length).toBeGreaterThanOrEqual(5);
		for (const block of darkOverrideBlocks) {
			for (const darkId of [
				"emo-dark",
				"metalheart",
				"cyber-violet",
				"acid-steel",
			]) {
				expect(block).toContain(`[data-theme="${darkId}"]`);
			}
		}

		const parseColor = (raw: string): [number, number, number, number] => {
			const trimmed = raw.trim();
			const rgba = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(
				trimmed,
			);
			if (rgba) {
				return [
					Number(rgba[1]),
					Number(rgba[2]),
					Number(rgba[3]),
					rgba[4] ? Number(rgba[4]) : 1,
				];
			}
			const n = Number.parseInt(trimmed.slice(1), 16);
			return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
		};
		const composite = (
			top: [number, number, number, number],
			bot: [number, number, number, number],
		): [number, number, number, number] => [
			top[0] * top[3] + bot[0] * (1 - top[3]),
			top[1] * top[3] + bot[1] * (1 - top[3]),
			top[2] * top[3] + bot[2] * (1 - top[3]),
			1,
		];
		const lum = (c: [number, number, number, number]) => {
			const ch = (v: number) => {
				const s = v / 255;
				return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
			};
			return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
		};
		const contrast = (
			a: [number, number, number, number],
			b: [number, number, number, number],
		) => {
			const la = lum(a);
			const lb = lum(b);
			return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
		};
		const getVar = (id: string, key: string) => {
			const match = new RegExp(`^\\[data-theme="${id}"\\]\\s*\\{`, "m").exec(
				css,
			);
			const open = css.indexOf("{", match?.index ?? 0);
			const block = css.slice(open + 1, css.indexOf("}", open));
			return new RegExp(`${key}:\\s*([^;]+);`).exec(block)?.[1] ?? "";
		};
		for (const id of [
			"aurora-vista",
			"citrus-breeze",
			"mercury-rose",
			"sunset-prism",
			"lavender-cloud",
		]) {
			const bg = parseColor(getVar(id, "--dp-bg"));
			const panel = composite(parseColor(getVar(id, "--dp-panel")), bg);
			const online = parseColor(getVar(id, "--dp-online"));
			const titleInk = parseColor(getVar(id, "--dp-title-ink"));
			const titleA = composite(parseColor(getVar(id, "--dp-title-a")), bg);
			const titleB = composite(parseColor(getVar(id, "--dp-title-b")), bg);
			const wheel = composite(
				parseColor(getVar(id, "--dp-wheel-center")),
				panel,
			);
			const wheelInk = parseColor(getVar(id, "--dp-wheel-center-ink"));
			expect(contrast(online, panel), `${id} --dp-online`).toBeGreaterThan(4.5);
			expect(contrast(titleInk, titleA), `${id} --dp-title-a`).toBeGreaterThan(
				4.5,
			);
			expect(contrast(titleInk, titleB), `${id} --dp-title-b`).toBeGreaterThan(
				4.5,
			);
			expect(
				contrast(wheelInk, wheel),
				`${id} --dp-wheel-center`,
			).toBeGreaterThan(4.5);
			const glass = composite(parseColor(getVar(id, "--dp-glass")), bg);
			const dangerBg = composite(
				parseColor(getVar(id, "--dp-danger-soft")),
				glass,
			);
			const okBg = composite(parseColor(getVar(id, "--dp-ok-soft")), glass);
			expect(
				contrast(parseColor(getVar(id, "--dp-danger")), dangerBg),
				`${id} --dp-danger over glass`,
			).toBeGreaterThan(4.5);
			expect(
				contrast(parseColor(getVar(id, "--dp-ok")), okBg),
				`${id} --dp-ok over glass`,
			).toBeGreaterThan(4.5);
		}
		for (const id of ["emo-dark", "metalheart", "cyber-violet", "acid-steel"]) {
			const bg = parseColor(getVar(id, "--dp-bg"));
			const panel = composite(parseColor(getVar(id, "--dp-panel")), bg);
			const lcd = composite(parseColor(getVar(id, "--dp-lcd-bg")), bg);
			for (const kind of ["danger", "ok"] as const) {
				const fg = parseColor(getVar(id, `--dp-${kind}`));
				const base = composite(
					parseColor(getVar(id, `--dp-${kind}-soft`)),
					panel,
				);
				const top = composite([255, 255, 255, 0.04], base);
				expect(contrast(fg, top), `${id} ${kind} top`).toBeGreaterThan(4.5);
			}
			const overdueRow = composite(
				parseColor(getVar(id, "--dp-danger-soft")),
				lcd,
			);
			const overdueBtn = composite(
				parseColor(getVar(id, "--dp-danger-soft")),
				overdueRow,
			);
			const overdueTop = composite([255, 255, 255, 0.04], overdueBtn);
			expect(
				contrast(parseColor(getVar(id, "--dp-danger")), overdueTop),
				`${id} overdue danger btn`,
			).toBeGreaterThan(4.5);
		}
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
