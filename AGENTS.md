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

## Security Invariants

- Keep `import "server-only";` at the top of all DB, auth, and repository modules (`src/db/index.ts`, `src/lib/auth/session.ts`, `src/lib/deadlines/repository.ts`).
- Scope every query and mutation on user-owned tables by `userId` in the repository layer; never trust client-supplied `userId`.
- Return `404` for both missing records and cross-user access to avoid leaking resource existence.
- Validate all route params, query strings, and JSON bodies with Zod; reject invalid inputs with `400` before calling repositories.
- Derive request identity via `getCurrentUser()` in every API route; keep the temporary dev session hard-disabled in production.
- Preserve `SPEC.md` non-goals (no custom HTML/CSS injection).
