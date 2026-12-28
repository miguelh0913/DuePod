# DuePod

**Your semester, tracked like it's 2008.**

**Live app:** [https://duepod.fyi](https://duepod.fyi)  
**Mobile:** Installable PWA (Add to Home Screen on iOS & Android); Android Play Store wrapper planned later

DuePod is a student deadline tracker, syllabus-to-calendar parser, and personal MP3 study jukebox wrapped in a **MySpace × WinRAR** hybrid UI—beveled desktop window chrome, archive-style file tables, an `ONLINE NOW` profile card with a mood status emoji, a persistent mini audio deck, a dynamic stress meter that escalates from _Chill_ to _Full Panic!!_, and a working click wheel on mobile.

## Features

- **MySpace × WinRAR Hybrid UI** – Beveled 3D window chrome, gradient title bar, menu bar, toolbar, status bar, MySpace checkerboard backdrop, and crisp archive tables on desktop—paired with a recessed LCD screen, compact Now Playing bar, and interactive circular click wheel on mobile.
- **Mood Status Emoji & Profile Handle** – Pick a custom handle (`xX_name_Xx`) and an allowlisted mood emoji next to your username (e.g., `🎧 vibing`, `💀 dead inside`, `☕ caffeinated`, `🔥 locked in`), persisted to your profile.
- **MP3 Upload & Built-In Jukebox** – Upload private `.mp3` tracks (`audio/mpeg`, up to 15 MB, max 20 tracks per account) with server-side ID3/MPEG Layer III header validation, persistent playback across views via the sidebar **Audio Deck** and mobile **Now Playing** bar, equalizer bars, seek/volume controls, repeat/shuffle, and Range-aware streaming.
- **Passwordless `.edu` Sign-In** – Sign in with a 6-digit email OTP code via Resend (`mail.duepod.fyi`).
- **Syllabus PDF Parsing (No AI Rate Limits)** – Upload a course syllabus PDF and parse it locally using `unpdf` positional layout extraction (`x, y, width, height` row/table reconstruction, like Python's `pdfplumber`/`pymupdf`) to pull assignments, exams, due dates, and grade weights—fast, deterministic, and free of external AI rate limits.
- **Courses & Deadlines** – Organize deadlines by course with create, edit, complete, and delete flows.
- **Dynamic Mood Engine** – Automatic stress percentage (`0–100%`) and segmented mood meter (_Chill_ → _Sweating_ → _Full Panic!!_) based on your nearest upcoming deadline, grade weight, and overdue items.
- **Wall of Shame & Hall of Fame** – Track upcoming/overdue work and survived milestones, with desktop keyboard navigation (`j`/`k` to move, `Enter` to toggle Survived).
- **Frutiger Aero & Y2K Skins** – Switch between bright **Frutiger Aero / Liquid Glass** skins (`aero-glass`, `neon-lime`, `hot-magenta`) plus dark Vista **Midnight Aero** (`emo-dark`).
- **Calendar Export (`.ics`)** – Export upcoming deadlines with 24-hour reminder alarms.

## Coming Soon

- **Android Play Store Wrapper** – Optional TWA/Capacitor packaging of the PWA for Android.
- **Study Buddies** – `.edu` friend lists (Top 8 style) and shared study rooms.
- **Two-Way Calendar Sync** – Google and Apple Calendar sync (in addition to `.ics` export).

## Stack

- **App:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Database & Storage:** Neon Postgres (Drizzle ORM) and Neon Object Storage (S3-compatible, also compatible with Cloudflare R2) for private PDFs and `.mp3` tracks
- **Email & Rate Limiting:** Resend (`mail.duepod.fyi`) and Upstash Redis
- **Syllabus Parsing:** `unpdf` positional text extraction + deterministic TypeScript row/table parser (zero external AI API calls)

## Local Development

```bash
pnpm install
docker compose up -d postgres
cp .env.example .env.local
pnpm db:migrate
pnpm dev
```

In non-production environments, Resend, Upstash Redis, and object storage fall back to local dev adapters when unset (OTP codes log to stdout and PDF/MP3 uploads write to `.local-uploads`). Syllabus PDF parsing always runs locally in-app with no external API key required.

```bash
pnpm check      # typecheck, Biome lint/format, and Vitest unit/route tests
pnpm build      # production build
pnpm test:e2e   # Playwright E2E suite (requires Postgres + migrations)
```

For deployment and production configuration details (including allowing `Content-Type: audio/mpeg` alongside `application/pdf` if your bucket enforces CORS on browser `PUT` uploads), see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
