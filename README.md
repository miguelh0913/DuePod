# DuePod

**Your semester, tracked like it's 2008.**

**Live app:** [https://duepod.fyi](https://duepod.fyi)  
**Mobile apps:** Coming soon to **Google Play** and the **App Store**

DuePod is a student deadline tracker and syllabus-to-calendar parser wrapped in a late-2000s handheld MP3 player UI—complete with a working click wheel on mobile, glowing progress bars, and a mood badge that escalates from _Chill_ to _Full Panic!!_ as deadlines close in.

## Features

- **Passwordless `.edu` Sign-In** – Sign in with a 6-digit email OTP code via Resend (`mail.duepod.fyi`).
- **Syllabus PDF Parsing** – Upload a course syllabus PDF and let AI extract assignments, exams, due dates, and grade weights for quick review and batch saving.
- **Courses & Deadlines** – Organize deadlines by course with create, edit, complete, and delete flows.
- **Dynamic Mood Engine** – Automatic stress percentage (`0–100%`) and mood badge (_Chill_ → _Sweating_ → _Full Panic!!_) based on your nearest upcoming deadline, grade weight, and overdue items.
- **Upcoming & Survived Views** – Track upcoming work and completed milestones, with desktop keyboard navigation (`j`/`k` to move, `Enter` to toggle Survived).
- **Handheld MP3 Player UI** – Glossy LCD screen paired with an interactive click wheel on mobile.
- **Y2K Themes & Handle** – Switch between curated theme presets (`emo-dark`, `neon-lime`, `hot-magenta`), toggle scanlines, and customize your handle.
- **Calendar Export (`.ics`)** – Export upcoming deadlines (optionally filtered by course) with 24-hour reminder alarms.

## Coming Soon

- **Mobile Apps** – Native apps coming soon to **Google Play** and the **App Store**.
- **Study Buddies** – `.edu` friend lists and shared study rooms.
- **Two-Way Calendar Sync** – Google and Apple Calendar sync (in addition to `.ics` export).

## Stack

- **App:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Database & Storage:** Neon Postgres (Drizzle ORM) and Neon Object Storage (S3-compatible, also compatible with Cloudflare R2)
- **Email & Rate Limiting:** Resend (`mail.duepod.fyi`) and Upstash Redis
- **Syllabus Parsing:** `unpdf` + OpenAI-compatible AI endpoint (configured with Gemini)

## Local Development

```bash
pnpm install
docker compose up -d postgres
cp .env.example .env.local
pnpm db:migrate
pnpm dev
```

In non-production environments, Resend, Upstash Redis, object storage, and the AI provider fall back to local dev adapters when unset (OTP codes log to stdout and uploads write to `.local-uploads`).

```bash
pnpm check      # typecheck, Biome lint/format, and Vitest unit/route tests
pnpm build      # production build
pnpm test:e2e   # Playwright E2E suite (requires Postgres + migrations)
```

For deployment and production configuration details, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
