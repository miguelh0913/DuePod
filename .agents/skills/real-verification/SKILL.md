---
name: real-verification
description: >-
  End-to-end verification standard for DuePod using real running examples,
  Playwright screenshots, and screen-recorded video—plus keeping code minimal
  with few to no comments. Use this skill whenever implementing, fixing, or
  verifying any feature before declaring it ready.
---

# Real Verification (Screenshots, Video & Minimal Comments)

A feature or fix is **not** verified until you run **one real example** end-to-end and inspect actual visual evidence (screenshots and/or recorded video). Green unit tests, typechecks, and lint are necessary baselines—never proof that the feature works for a user.

## 1. Code Hygiene: Few to No Comments

- Write self-documenting code with clear names and small functions.
- Leave **few to no comments** in production code. Do **not** write explanatory comments to justify fragile, clever, or sloppy workarounds—simplify the code or fix the root cause instead.
- Only keep comments when strictly required by tooling (e.g., `biome-ignore`, `turbopackIgnore`) or a non-obvious external protocol/security constraint that cannot be expressed in code.

## 2. Verification Procedure (Every New Feature / User-Facing Fix)

1. **Automated baseline:** Run `pnpm check` (`typecheck`, `lint`, `test` including `src/lib/guardrails.test.ts`) and `pnpm build` when routes/assets change.
2. **Run one real end-to-end example:**
   - Start or target the real running app (local `next dev` / `next start` against Postgres, or live preview/prod when safe).
   - Execute the actual user flow via Playwright with video and screenshot capture enabled (e.g., `npx playwright test <spec> --project=chromium --retries=0` or a focused Playwright script recording to `test-results/`).
   - For mobile/PWA/layout changes, capture **both** desktop (`1280×800`) and mobile (`390×844`) viewports.
   - For backend/API-only changes, run a real request against the live/local server and verify actual HTTP status, headers, and response/DB state (plus cleanup of test rows).
3. **Inspect the evidence yourself:**
   - Open every captured screenshot PNG (and key frames of the recorded `.webm`/`.mp4` video) with `read_file` to verify layout, text contrast, overflow, interactive state changes, and zero broken assets.
   - Confirm zero unexpected browser console errors or failed network requests (`>= 400`).
4. **Report concrete proof:**
   - Link the screenshot/video paths in your response (or note where Playwright saved them under `test-results/`).
   - State plainly what you actually observed—and explicitly call out anything you could **not** verify visually or on a real device.
5. **Pair with independent review:** After real verification passes, run `.agents/skills/independent-code-review/SKILL.md` in a fresh read-only subagent before declaring work ready to merge.

## What Is NOT Acceptable

- Declaring a UI feature "done" based only on unit tests or `tsc`/`biome`.
- Recording a screenshot/video and never opening it to inspect what actually rendered.
- Leaving TODO/hack/rationalizing comments instead of fixing the code.
