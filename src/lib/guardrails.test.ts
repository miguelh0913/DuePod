import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { DUEPOD_VIEWS } from "./ui/duepod-view";

const ROOT = process.cwd();
const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function readText(relPath: string): string {
	return readFileSync(path.join(ROOT, relPath), "utf8");
}

function walkFiles(dir: string, predicate: (filePath: string) => boolean) {
	const results: string[] = [];
	const absDir = path.join(ROOT, dir);
	if (!existsSync(absDir)) return results;

	for (const entry of readdirSync(absDir)) {
		const full = path.join(absDir, entry);
		const rel = path.relative(ROOT, full).replaceAll("\\", "/");
		if (statSync(full).isDirectory()) {
			results.push(...walkFiles(rel, predicate));
		} else if (predicate(rel)) {
			results.push(rel);
		}
	}
	return results.sort();
}

function parseSource(relPath: string): ts.SourceFile {
	return ts.createSourceFile(
		relPath,
		readText(relPath),
		ts.ScriptTarget.Latest,
		true,
		relPath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
	);
}

function hasExportModifier(node: ts.Node): boolean {
	if (!ts.canHaveModifiers(node)) return false;
	return (
		ts
			.getModifiers(node)
			?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false
	);
}

function collectCallNames(node: ts.Node): Set<string> {
	const names = new Set<string>();
	const visit = (cur: ts.Node) => {
		if (ts.isCallExpression(cur)) {
			if (ts.isIdentifier(cur.expression)) {
				names.add(cur.expression.text);
			} else if (ts.isPropertyAccessExpression(cur.expression)) {
				names.add(
					`${cur.expression.expression.getText()}.${cur.expression.name.text}`,
				);
			}
		}
		ts.forEachChild(cur, visit);
	};
	visit(node);
	return names;
}

function extractCssBlock(css: string, startMarker: RegExp): string | null {
	const match = startMarker.exec(css);
	if (!match) return null;
	const openIdx = css.indexOf("{", match.index);
	if (openIdx === -1) return null;
	let depth = 0;
	for (let i = openIdx; i < css.length; i += 1) {
		if (css[i] === "{") depth += 1;
		else if (css[i] === "}") {
			depth -= 1;
			if (depth === 0) return css.slice(openIdx + 1, i);
		}
	}
	return null;
}

function getExportedHandlers(sf: ts.SourceFile): {
	handlers: Array<{ method: string; node: ts.Node }>;
	reExports: string[];
} {
	const handlers: Array<{ method: string; node: ts.Node }> = [];
	const reExports: string[] = [];

	for (const stmt of sf.statements) {
		if (ts.isExportDeclaration(stmt)) {
			reExports.push(stmt.getText(sf));
			continue;
		}
		if (
			ts.isFunctionDeclaration(stmt) &&
			hasExportModifier(stmt) &&
			stmt.name &&
			HTTP_METHODS.has(stmt.name.text)
		) {
			handlers.push({ method: stmt.name.text, node: stmt });
		} else if (ts.isVariableStatement(stmt) && hasExportModifier(stmt)) {
			for (const decl of stmt.declarationList.declarations) {
				if (
					ts.isIdentifier(decl.name) &&
					HTTP_METHODS.has(decl.name.text) &&
					decl.initializer
				) {
					handlers.push({ method: decl.name.text, node: decl.initializer });
				}
			}
		}
	}

	return { handlers, reExports };
}

function extractComments(relPath: string): string[] {
	const text = readText(relPath);
	const comments: string[] = [];
	const sf = parseSource(relPath);
	const seen = new Set<number>();
	const addRanges = (ranges: readonly ts.CommentRange[] | undefined) => {
		if (!ranges) return;
		for (const range of ranges) {
			if (!seen.has(range.pos)) {
				seen.add(range.pos);
				comments.push(text.slice(range.pos, range.end));
			}
		}
	};
	const visit = (node: ts.Node) => {
		addRanges(ts.getLeadingCommentRanges(text, node.getFullStart()));
		addRanges(ts.getTrailingCommentRanges(text, node.getEnd()));
		for (const child of node.getChildren(sf)) {
			visit(child);
		}
	};
	visit(sf);
	return comments;
}

describe("repository guardrails (automated regression checks)", () => {
	it("forbids stale AI extraction mentions and AI API env vars in docs/env/syllabi", () => {
		const forbiddenPatterns = [
			/\bAI_API_KEY\b/,
			/\bAI_MODEL\b/,
			/\bAI_BASE_URL\b/,
			/\bGEMINI_API_KEY\b/,
			/\bGOOGLE_API_KEY\b/,
			/\bOPENAI_API_KEY\b/,
			/\bAI extraction\b/i,
		];

		const filesToCheck = [
			"README.md",
			"SPEC.md",
			".env.example",
			...walkFiles("docs", (f) => f.endsWith(".md")),
			...walkFiles("src/lib/syllabi", (f) => f.endsWith(".ts")),
		].filter((f) => existsSync(path.join(ROOT, f)));

		const violations: string[] = [];
		for (const file of filesToCheck) {
			const content = readText(file);
			for (const pattern of forbiddenPatterns) {
				if (pattern.test(content)) {
					violations.push(`${file} matched ${pattern}`);
				}
			}
		}

		expect(violations).toEqual([]);
	});

	it("keeps .agents/skills/duepod-feature-map/SKILL.md in sync with views, routes, tables, and icons", () => {
		const mapText = readText(".agents/skills/duepod-feature-map/SKILL.md");
		const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

		const missingViews = DUEPOD_VIEWS.filter(
			(v) => !new RegExp(`\\\`${escapeRe(v)}\\\``).test(mapText),
		);
		expect(missingViews, "Missing DUEPOD_VIEWS in feature map").toEqual([]);

		const routeFiles = walkFiles("src/app/api", (f) => f.endsWith("/route.ts"));
		const missingRoutes: string[] = [];
		for (const file of routeFiles) {
			const routePath = file
				.replace(/^src\/app\/api/, "")
				.replace(/\/route\.ts$/, "");
			const exactRouteRe = new RegExp(
				`(?<![\\w/\\[])${escapeRe(routePath)}(?![\\w/\\[])`,
			);
			if (!exactRouteRe.test(mapText)) {
				missingRoutes.push(routePath);
			}
		}
		expect(missingRoutes, "Missing API routes in feature map").toEqual([]);

		const schemaText = readText("src/db/schema.ts");
		const tableNames = Array.from(
			schemaText.matchAll(/pgTable\(\s*"([^"]+)"/g),
			(m) => m[1],
		).filter((name): name is string => Boolean(name));
		const missingTables = tableNames.filter(
			(t) => !new RegExp(`\\\`${escapeRe(t)}\\\``).test(mapText),
		);
		expect(missingTables, "Missing DB tables in feature map").toEqual([]);

		const pngIcons = walkFiles("public", (f) => f.endsWith(".png")).map((f) =>
			path.basename(f),
		);
		const missingIcons = pngIcons.filter((icon) => !mapText.includes(icon));
		expect(missingIcons, "Missing public/*.png icons in feature map").toEqual(
			[],
		);
	});

	it("validates workspace skill frontmatter and AGENTS.md .agents/ references", () => {
		const skillFiles = walkFiles(".agents/skills", (f) =>
			f.endsWith("/SKILL.md"),
		);
		expect(skillFiles.length).toBeGreaterThanOrEqual(3);

		for (const file of skillFiles) {
			const content = readText(file);
			expect(
				content.startsWith("---\n"),
				`${file} must start with YAML frontmatter`,
			).toBe(true);
			const endIdx = content.indexOf("\n---\n", 4);
			expect(
				endIdx,
				`${file} frontmatter must terminate with ---`,
			).toBeGreaterThan(4);
			const frontmatter = content.slice(4, endIdx);
			expect(frontmatter, `${file} missing name:`).toMatch(/^name:\s*\S+/m);
			expect(frontmatter, `${file} missing description:`).toMatch(
				/^description:\s*\S+/m,
			);
		}

		const agentsText = readText("AGENTS.md");
		const referencedPaths = Array.from(
			agentsText.matchAll(/\.agents\/[A-Za-z0-9._\-/]+\.md/g),
			(m) => m[0],
		);
		const missingRefs = referencedPaths.filter(
			(rel) => !existsSync(path.join(ROOT, rel)),
		);
		expect(missingRefs, "Dangling .agents/ references in AGENTS.md").toEqual(
			[],
		);
	});

	it("enforces server-only AST imports, per-handler CSRF/auth, bounded JSON, and dev-upload lockouts", () => {
		const serverOnlyFiles = Array.from(
			new Set([
				"src/db/index.ts",
				"src/lib/auth/session.ts",
				"src/lib/auth/crypto.ts",
				"src/lib/storage/r2.ts",
				"src/lib/rate-limit.ts",
				"src/lib/calendar/ics.ts",
				...walkFiles(
					"src/lib",
					(f) => f.endsWith("/repository.ts") && !f.endsWith(".test.ts"),
				),
			]),
		);
		for (const file of serverOnlyFiles) {
			const sf = parseSource(file);
			const hasServerOnly = sf.statements.some(
				(s) =>
					ts.isImportDeclaration(s) &&
					ts.isStringLiteral(s.moduleSpecifier) &&
					s.moduleSpecifier.text === "server-only",
			);
			expect(hasServerOnly, `${file} must import "server-only"`).toBe(true);
		}

		const publicRoutes = new Set([
			"src/app/api/health/route.ts",
			"src/app/api/auth/request/route.ts",
			"src/app/api/auth/verify/route.ts",
			"src/app/api/auth/logout/route.ts",
			"src/app/api/calendar/feed/[token]/route.ts",
		]);
		const devOnlyUploadRoutes = new Set([
			"src/app/api/syllabi/[jobId]/upload/route.ts",
			"src/app/api/tracks/[trackId]/upload/route.ts",
		]);

		const routeFiles = walkFiles("src/app/api", (f) => f.endsWith("/route.ts"));
		const rawJsonViolations: string[] = [];
		const csrfViolations: string[] = [];
		const authViolations: string[] = [];
		const reExportViolations: string[] = [];
		const lockoutViolations: string[] = [];

		for (const file of routeFiles) {
			const sf = parseSource(file);
			const { handlers, reExports } = getExportedHandlers(sf);
			if (reExports.length > 0) {
				reExportViolations.push(file);
			}

			const allCalls = collectCallNames(sf);
			for (const call of allCalls) {
				if (call.endsWith(".json")) {
					rawJsonViolations.push(`${file}:${call}`);
				}
			}

			for (const { method, node } of handlers) {
				const calls = collectCallNames(node);
				if (devOnlyUploadRoutes.has(file)) {
					if (!calls.has("isLocalStorageEnabled")) {
						lockoutViolations.push(`${file}:${method}`);
					}
				} else if (
					MUTATION_METHODS.has(method) &&
					!calls.has("verifySameOrigin")
				) {
					csrfViolations.push(`${file}:${method}`);
				}
				if (
					!publicRoutes.has(file) &&
					!calls.has("getCurrentUser") &&
					!calls.has("getSessionUser")
				) {
					authViolations.push(`${file}:${method}`);
				}
			}
		}

		expect(reExportViolations, "Do not re-export route handlers").toEqual([]);
		expect(
			rawJsonViolations,
			"Use readJsonBounded() instead of request.json()",
		).toEqual([]);
		expect(
			lockoutViolations,
			"Dev-only upload routes must call isLocalStorageEnabled()",
		).toEqual([]);
		expect(
			csrfViolations,
			"Mutation handlers must call verifySameOrigin(request)",
		).toEqual([]);
		expect(
			authViolations,
			"Protected handlers must call getCurrentUser()/getSessionUser()",
		).toEqual([]);
	});

	it("blocks dangerous DOM/code execution sinks across src/", () => {
		const srcFiles = walkFiles(
			"src",
			(f) =>
				(f.endsWith(".ts") || f.endsWith(".tsx")) &&
				!f.endsWith(".test.ts") &&
				!f.endsWith(".test.tsx"),
		);
		const dangerous = [
			/\bdangerouslySetInnerHTML\b/,
			/\.innerHTML\s*=/,
			/\beval\s*\(/,
			/\bnew\s+Function\s*\(/,
		];
		const hits: string[] = [];
		for (const file of srcFiles) {
			const content = readText(file);
			for (const re of dangerous) {
				if (re.test(content)) {
					hits.push(`${file} matched ${re}`);
				}
			}
		}
		expect(hits).toEqual([]);
	});

	it("keeps scripts/verify-prod.sh aligned with every exported API (method, path)", () => {
		const scriptNoComments = readText("scripts/verify-prod.sh")
			.split("\n")
			.filter((line) => !line.trimStart().startsWith("#"))
			.join("\n");
		const skip = new Set([
			"/health",
			"/auth/request",
			"/auth/verify",
			"/auth/logout",
			"/calendar/feed/[token]",
		]);
		const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

		const routeFiles = walkFiles("src/app/api", (f) => f.endsWith("/route.ts"));
		const missing: string[] = [];
		for (const file of routeFiles) {
			const routePath = file
				.replace(/^src\/app\/api/, "")
				.replace(/\/route\.ts$/, "");
			if (skip.has(routePath)) continue;
			const normalized = `/api${routePath.replace(/\[[^\]]+\]/g, "$DUMMY_UUID")}`;
			const { handlers } = getExportedHandlers(parseSource(file));
			for (const { method } of handlers) {
				const pattern =
					method === "PUT"
						? new RegExp(
								`-X\\s+PUT[\\s\\S]{0,160}${escapeRe(normalized)}(?![\\w/$\\[])`,
							)
						: new RegExp(
								`check_unauth\\s+"${method}"\\s+"${escapeRe(normalized)}"`,
							);
				if (!pattern.test(scriptNoComments)) {
					missing.push(`${method} /api${routePath}`);
				}
			}
		}
		expect(
			missing,
			"Add missing (method, path) checks to scripts/verify-prod.sh",
		).toEqual([]);
	});

	it("preserves PWA status bar contrast, orientation flexibility, and all 4 safe-area insets", () => {
		const layoutText = readText("src/app/layout.tsx");
		expect(layoutText).toContain('statusBarStyle: "default"');

		const manifestText = readText("src/app/manifest.ts");
		expect(manifestText).not.toMatch(/orientation\s*:\s*['"]portrait/);

		const cssText = readText("src/app/globals.css");
		const mobileSafe = extractCssBlock(cssText, /\.duepod-safe-shell\s*\{/);
		const mediaBlock = extractCssBlock(
			cssText,
			/@media\s*\(min-width:\s*768px\)\s*\{/,
		);
		const desktopSafe = mediaBlock
			? extractCssBlock(mediaBlock, /\.duepod-safe-shell\s*\{/)
			: null;

		for (const [label, block] of [
			["mobile .duepod-safe-shell", mobileSafe],
			["desktop 768px .duepod-safe-shell", desktopSafe],
		] as const) {
			expect(block, `Missing ${label}`).not.toBeNull();
			for (const side of ["top", "right", "bottom", "left"]) {
				expect(block, `${label} missing safe-area-inset-${side}`).toContain(
					`env(safe-area-inset-${side})`,
				);
			}
		}
	});

	it("enforces minimal comments and blocks slop/workaround comments in src/", () => {
		const srcFiles = walkFiles(
			"src",
			(f) =>
				(f.endsWith(".ts") || f.endsWith(".tsx")) &&
				!f.endsWith(".test.ts") &&
				!f.endsWith(".test.tsx"),
		);
		const slopWord = /\b(TODO|FIXME|HACK|XXX|workaround|temporary fix|slop)\b/i;
		const violations: string[] = [];

		for (const file of srcFiles) {
			const lines = readText(file).split("\n");
			const comments = extractComments(file);
			let commentLineCount = 0;
			for (const comment of comments) {
				commentLineCount += comment.split("\n").length;
				if (slopWord.test(comment)) {
					violations.push(`${file}: contains slop/workaround comment`);
				}
			}
			const density = commentLineCount / Math.max(1, lines.length);
			if (lines.length >= 30 && density > 0.12) {
				violations.push(
					`${file}: comment density ${Math.round(density * 100)}% exceeds 12%`,
				);
			}
		}
		expect(violations).toEqual([]);
	});

	it("keeps the removed stacked-books ArchiveBooksIcon out of src/", () => {
		const srcFiles = walkFiles(
			"src",
			(f) =>
				(f.endsWith(".ts") || f.endsWith(".tsx")) &&
				!f.endsWith(".test.ts") &&
				!f.endsWith(".test.tsx"),
		);
		const hits = srcFiles.filter((file) =>
			readText(file).includes("ArchiveBooksIcon"),
		);
		expect(hits).toEqual([]);
	});
});
