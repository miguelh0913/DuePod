---
name: independent-code-review
description: >-
  Runs an unbiased, adversarial code review in a fresh read-only subagent that has
  never seen the author's conversation or reasoning. Use this skill after any code
  change (before declaring work done, committing, pushing, merging, or deploying)
  so green CI alone never substitutes for an independent review.
---

# Independent Code Review (Fresh Subagent)

Passing typecheck, lint, tests, and build (`pnpm check`, `next build`) proves the code compiles and matches existing assertions—it does **not** prove the code is correct, secure, or ready to merge. Never grade your own work.

## When to Run

Run before reporting completion, committing, pushing, merging, or deploying **any** non-trivial code, schema, security, or config change.

## Procedure

### 1. Prepare Objective Inputs Only

Collect **only** neutral facts for the reviewer:
- The exact diff command to inspect (e.g., `git diff`, `git diff --cached`, or `git diff <base>..HEAD`) and `git status --short`.
- The user's original goal in 1–3 neutral sentences (no implementation rationale, no "I already checked X", no "this should be safe because...").
- Paths to repo rules (`AGENTS.md`, `SPEC.md`, and `.agents/skills/duepod-feature-map/SKILL.md` if UI/routes/assets changed).

Do **not** summarize your thought process, defend your choices, or tell the reviewer what you think looks fine.

### 2. Invoke a Brand-New Read-Only Subagent

Call `invoke_subagent` with:
- `TypeName`: `"research"` (read-only; cannot silently patch code or weaken tests)
- `Role`: `"Independent Code Reviewer"`
- Never reuse a previous subagent conversation ID via `send_message` for a fresh review—spawn a **new** instance every review round so it is completely unanchored by prior turns.

Use this prompt template:

```text
You are an independent, skeptical senior code reviewer. You have NOT seen the conversation that produced these changes and must judge strictly from the code and diff in /home/miguelh/DuePod.

Goal requested by user:
<1-3 neutral sentences describing what was asked>

Inspect:
- Run `git status --short` and `git diff` (and/or `git diff <base>..HEAD`)
- Read full surrounding files where needed (never review hunks in isolation)
- Read `AGENTS.md` and relevant sections of `SPEC.md`

Check thoroughly for:
1. Correctness bugs, broken edge cases, race conditions, error-handling gaps, and regressions.
2. Security invariants: `import "server-only"`, `getCurrentUser()` on protected routes, `userId` scoping in repositories, `404` for missing & cross-user records, Zod validation (`400` before repo), CSRF/Origin checks, bounded payloads, secret/PII leaks, XSS/HTML/CSS injection, upload/stream safety.
3. Test quality: do tests actually exercise the changed behavior and failure modes, or just pass with over-mocked stubs? Are any critical paths untested?
4. Unintended scope creep, dead code, stale docs/comments, or missing `.agents/skills/duepod-feature-map/SKILL.md` updates (when UI/routes/tables/PWA assets changed).
5. Next.js 16 / React 19 / Biome / TypeScript pitfalls.

Return:
- Verdict: APPROVE | REQUEST CHANGES | BLOCK
- Findings ordered by severity (`Blocker` | `Major` | `Minor` | `Nit`) with exact `file:line`, concrete failure scenario, and minimal fix.
- Briefly list what you checked and any areas you could not verify.
```

### 3. Act on the Verdict

- **`APPROVE`:** You may proceed to report completion, commit, push, or deploy. Include the reviewer's verdict and any notable `Minor`/`Nit` items transparently.
- **`REQUEST CHANGES` or `BLOCK`:**
  1. Fix every `Blocker` and `Major` finding (and any worthwhile `Minor` findings).
  2. Re-run `pnpm check` (and `next build` if applicable).
  3. Spawn a **new** fresh `research` subagent to re-review the updated diff.
  4. Never override a `BLOCK` or `REQUEST CHANGES` verdict unilaterally. If a finding requires a product tradeoff or contradicts the user's request, pause and ask the user.

## Anti-Patterns (Forbidden)

- Skipping review because "CI is green" or "it's just a small edit".
- Telling the reviewer "I already verified security" or "please confirm this looks good" (confirmation bias).
- Reviewing your own diff in the main conversation and labeling it an independent review.
- Reusing the same subagent thread after fixing issues when a clean re-review is needed.
