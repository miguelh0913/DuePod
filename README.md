# DuePod
DuePod is a late-2000s MP3 player–inspired syllabus parser and student deadline tracker. Drop in a PDF to extract assignments, exam dates, and grading weights, then navigate your "Upcoming Trauma" and "Survived" lists with a tactile click wheel, dynamic mood badges, Y2K emo pop-punk themes, and .ics calendar sync.

# 🎧 DuePod

**Your semester, tracked like it’s 2008.**

DuePod is a production-ready student deadline tracker and syllabus-to-calendar parser wrapped in a nostalgic, late-2000s Y2K emo pop-punk aesthetic. Built to replace sterile corporate to-do apps with a tactile handheld MP3 player UI—complete with a working scroll wheel on mobile, glowing progress bars, and a mood badge that escalates from *Chill* to *Full Panic* as exams close in.

## ✨ Features
- **Syllabus PDF Extractor** – Drag and drop a course syllabus to auto-extract assignments, exams, and grading weights.
- **Tactile MP3 Player UI (Mobile)** – Navigate your **Upcoming Trauma** and **Survived** lists using a responsive click wheel and hardware-style controls.
- **Real-Time Mood & Countdown System** – Dynamic urgency states and pixel progress bars powered by exact deadline weights.
- **Top 8 Study Buddies** – Connect with classmates via `.edu`-verified accounts and share live study statuses.
- **Safe Y2K Customization** – Switch between dark charcoal, neon magenta, and electric lime presets with validated CSS theme tokens.
- **Calendar Sync** – Export deadlines as `.ics` files or sync directly with Google Calendar.

## 🛠️ Tech Stack
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS
- **Backend & DB:** PostgreSQL, Drizzle ORM, Redis (Upstash)
- **Auth & Storage:** `.edu` email verification, Cloudflare R2 (presigned uploads)
- **Observability:** Sentry, Zod validation
