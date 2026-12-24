# 🎧 DuePod

**Your semester, tracked like it’s 2008.**

DuePod is a student deadline tracker and syllabus-to-calendar parser wrapped in a late-2000s Y2K emo pop-punk handheld MP3 player UI—complete with a working click wheel on mobile, glowing progress bars, and a mood badge that escalates from _Chill_ to _Full Panic!!_ as deadlines close in.

## ✨ Shipped in v1.0

- **Passwordless `.edu` OTP Auth** – 6-digit email OTP verification backed by hashed PostgreSQL sessions (`__Host-duepod_session` in production, `duepod_session` in dev) and Resend email delivery.
- **Syllabus PDF Parsing (Cloudflare R2 + AI)** – Presigned PDF uploads (10 MB cap) with `%PDF-` magic-byte verification, scanned/empty-PDF rejection, per-user hourly quota enforcement (`5 jobs/hr` guarded by `pg_advisory_xact_lock`), and AI extraction with review/edit before batch save.
- **Courses & Deadlines CRUD** – Full create, edit, status toggle, and delete flows scoped per user, including a `409` delete conflict guard when a course still has tracked deadlines.
- **Deterministic Mood Engine** – Automatic stress percentage (`0–100%`) and mood badge (_Chill_ → _Sweating_ → _Full Panic!!_) derived from the nearest upcoming deadline, grade weight, and overdue boost.
- **Wall of Shame & Hall of Fame** – Separate views for `upcoming` and `survived` deadlines, with desktop keyboard navigation (`j`/`k` to move, `Enter` to toggle Survived).
- **Handheld MP3 Player Mobile Shell** – Tactile mobile layout featuring a glossy LCD screen over an interactive click wheel.
- **Safe Y2K Theme & Handle Customization** – Allowlisted theme presets (`emo-dark`, `neon-lime`, `hot-magenta`), scanlines toggle, and editable handle (`PATCH /api/profile/handle`) with no custom HTML/CSS injection.
- **RFC 5545 `.ics` Calendar Export** – One-way download (`GET /api/calendar/export.ics`) of upcoming deadlines (optionally filtered by `?courseId=`) with 24-hour `VALARM` reminders.
- **Security Hardening & Rate Limiting** – Upstash Redis sliding-window rate limits, static CSP & security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS), strict Zod validation, `userId`-scoped repositories, and `404` responses on missing or cross-user resources.
- **Automated Testing** – Vitest unit/route tests and a Playwright E2E suite covering auth, core CRUD flows, syllabus upload/parse, `.ics` export, IDOR isolation, and the mobile shell.

## 🛠️ Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend & DB:** PostgreSQL 16 (Drizzle ORM + `postgres-js` with `{ prepare: false }` for transaction-pooler compatibility)
- **Auth, Email & Rate Limiting:** `.edu` OTP via Resend, Upstash Redis sliding-window rate limiting
- **Storage & Extraction:** Cloudflare R2 presigned uploads, `unpdf`, OpenAI-compatible AI endpoint, Zod validation
- **Tooling & Tests:** `pnpm`, Biome, Vitest, Playwright

## 🚀 Local Setup

1. **Install dependencies:**

   ```bash
   pnpm install
   ```

2. **Start local PostgreSQL:**

   ```bash
   docker compose up -d postgres
   ```

3. **Configure environment variables:**

   ```bash
   cp .env.example .env.local
   ```

   Update `DATABASE_URL` if needed. In non-production environments, Resend, Upstash Redis, Cloudflare R2, and the AI provider fall back to local dev adapters when unset (OTP codes log to stdout and uploads write to `.local-uploads`).

4. **Apply database migrations:**

   ```bash
   pnpm db:migrate
   ```

   _(Optional: run `pnpm db:seed` for sample data.)_

5. **Run the dev server:**

   ```bash
   pnpm dev
   ```

## ✅ Checks & Tests

```bash
# Typegen, TypeScript, Biome lint/format check, and Vitest unit/route tests
pnpm check

# Production build
pnpm build

# Playwright E2E suite (requires Postgres + migrations applied)
pnpm exec playwright install chromium
pnpm test:e2e
```

## 📦 Production Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Vercel environment variables, pooled vs. direct Postgres migration setup, Cloudflare R2 CORS policy, Resend domain verification, and running `scripts/verify-prod.sh`.

## 🗺️ Roadmap (v1.1+)

- **Top 8 Study Buddies** – `.edu` friend graphs and shared study rooms.
- **Two-Way Calendar Sync** – Google and Apple Calendar OAuth sync (v1.0 ships one-way `.ics` export only).
- **Sentry Observability** – Error tracking and performance monitoring integration.
