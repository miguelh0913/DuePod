<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Guardrails

- After every code change, run `pnpm check` (`typecheck`, `lint`, and `test`) and ensure it passes before reporting completion.
- Green CI does not mean code is ready to merge. Never grade your own work—before finishing, committing, pushing, or merging any non-trivial change, follow `.agents/skills/independent-code-review/SKILL.md` to run an unbiased review in a **fresh** read-only subagent that has never seen this conversation's reasoning.
- For any new feature or user-facing fix, follow `.agents/skills/real-verification/SKILL.md`: run one real end-to-end example with screenshot/video capture (Playwright) and inspect the visual evidence before claiming it is ready.
- Leave few to no comments in code—do not use comments to justify fragile, clever, or sloppy implementations. Refactor for clarity instead.
- Whenever adding, moving, renaming, or removing any UI feature, region, control, view, API route, DB table, or PWA asset, update `.agents/skills/duepod-feature-map/SKILL.md` in the same change.
- Turn every user correction into an automated failing check (in `src/lib/guardrails.test.ts` or the relevant domain test) so the mistake fails `pnpm check` and CI automatically if it ever happens again.

## Security Invariants

- Keep `import "server-only";` at the top of all DB, auth, and repository modules (`src/db/index.ts`, `src/lib/auth/session.ts`, `src/lib/deadlines/repository.ts`).
- Scope every query and mutation on user-owned tables by `userId` in the repository layer; never trust client-supplied `userId`.
- Return `404` for both missing records and cross-user access to avoid leaking resource existence.
- Validate all route params, query strings, and JSON bodies with Zod; reject invalid inputs with `400` before calling repositories.
- Derive request identity via `getCurrentUser()` in every API route; keep the temporary dev session hard-disabled in production.
- Preserve `SPEC.md` non-goals (no custom HTML/CSS injection).
