# DuePod — Technical Specification (v1.1)

**Summary:** DuePod is a late-2000s MP3 player–inspired syllabus parser, student deadline tracker, and personal study jukebox. Students upload course syllabi (PDF) to extract deadlines and grading weights, upload personal `.mp3` tracks to soundtrack their crunch sessions, express their status with a mood emoji next to their username, and manage their semester through a tactile **MySpace × WinRAR** hybrid UI (beveled desktop window chrome, file-archive tables, profile mood box, mini audio deck, and mobile click-wheel shell).

**Stack:** Next.js (App Router, TypeScript), Tailwind CSS, PostgreSQL (Drizzle ORM), Redis (Upstash), Cloudflare R2 / Neon Object Storage (S3-compatible), Zod.

---

## 1. Core User Flows

1. **Campus Onboarding & Auth**
   - User enters a `.edu` email address → receives a one-time magic link/OTP → verifies account.
   - User picks a handle (`xX_name_Xx`), an optional **Mood Status Emoji** next to their username (e.g., `🎧`, `💀`, `😭`, `🔥`, `☕`, `🫠`, `📚`, `😎`), and a validated Aero/Metalheart/Prism skin preset from the 12-theme library (4 quick-picks plus the **More** grid modal) → lands on the DuePod window dashboard.
2. **Syllabus PDF Ingestion (Local Layout Parser)**
   - User opens **Syllabus PDF** → client requests a short-lived presigned URL → uploads PDF directly to private S3/R2 object storage (or local dev adapter).
   - Server reads the PDF bounded from storage, extracts **positional text spans** (`x, y, width, height`) via `unpdf` (`extractTextItems`, analogous to Python's `pymupdf` / `pdfplumber`), reconstructs visual rows and table columns, and runs a **deterministic TypeScript deadline parser** (zero external AI calls, zero AI rate limits).
   - User reviews and edits the extracted list of assignments, due dates, and grading weights, then confirms to save them to their active semester.
3. **MP3 Upload & Built-In Audio Player (Jukebox)**
   - User opens **Jukebox** (or the quick-upload trigger in the sidebar Mini-Player) and selects an `.mp3` file (`audio/mpeg`, `<= 15 MB`, max 20 tracks per account).
   - Client requests a short-lived presigned upload URL (`POST /api/tracks/presign`), uploads the `.mp3` bytes directly to private object storage (or the dev local adapter), then calls `POST /api/tracks/:trackId/complete` so the server validates size bounds and MP3 magic bytes (`ID3` header or valid MPEG Audio Layer III frame sync) before marking the track `ready`.
   - Audio playback lives persistently across view switches via an authenticated stream endpoint (`GET /api/tracks/:trackId/stream`, returning `302` to a short-lived presigned GET URL on R2/Neon or HTTP `206 Partial Content` byte-range streaming in local dev).
   - **Desktop:** Compact MySpace-style **Profile Audio Deck** embedded in the left sidebar (LCD title readout, elapsed/total timer, retro CSS equalizer bars, seek bar, volume slider, prev/play-pause/stop/next, loop/shuffle toggles) plus a full **Jukebox** archive view for uploading and managing tracks.
   - **Mobile:** Sleek docked **Now Playing** mini-bar above the tactile click wheel, plus full access to the **Jukebox** view via the tab strip or click-wheel `MENU`.
4. **MySpace × WinRAR Navigation & Deadline Survival**
   - **Desktop:** Classic beveled **WinRAR desktop window** (`title bar` with gradient strip & caption controls, `menu bar`, `icon toolbar`, `bottom status bar` with sunken panes) paired with a **MySpace profile module** (pixel-framed emblem, `ONLINE NOW` indicator, editable handle, clickable **Mood Status Emoji** badge & status label, and mini MP3 player). Deadlines render in a crisp, scannable archive table (`#`, `Course`, `Assignment`, `Type`, `Weight`, `Due`, `Actions`) with keyboard shortcuts (`j`/`k` to navigate, `Enter` to toggle Survived).
   - **Mobile:** Top compact profile/status header with clickable mood emoji + recessed LCD screen (**Wall of Shame**, **Hall of Fame**, **Courses**, **Syllabus PDF**, **Jukebox**) + docked Now Playing bar + interactive circular click wheel.
   - **Dynamic Mood Engine:** Stress level (`0–100%`) and Stress Mood (_Chill_ → _Sweating_ → _Full Panic!!_) recalculate automatically based on the nearest upcoming deadline and its grade weight. (Distinct from the user's self-selected profile Mood Emoji next to their username.)
5. **Calendar Export**
   - User clicks **Export `.ics`** in the toolbar/sidebar/menu → browser downloads an RFC 5545 `.ics` file containing all upcoming deadlines with 24-hour reminder alarms.

---

## 2. Data Models (PostgreSQL)

| Table            | Key Columns & Constraints                                                                                                                                                                                                                           | Purpose                                                                            |
| :--------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| **`users`**      | `id` (UUID PK), `email` (UNIQUE, `.edu`), `username` (UNIQUE), `mood_emoji` (TEXT, nullable, allowlisted emoji), `theme_config` (JSONB), `created_at`                                                                                               | Core student account, mood status emoji, and allowlisted Y2K UI skin tokens.       |
| **`courses`**    | `id` (UUID PK), `user_id` (FK → `users`), `code` (e.g., `ORGO 201`), `professor`, `term`, `syllabus_key` (R2 key)                                                                                                                                   | Groups deadlines by class and stores the original PDF reference.                   |
| **`deadlines`**  | `id` (UUID PK), `user_id` (FK), `course_id` (FK), `title`, `type` (`exam`\|`lab`\|`project`\|`quiz`), `due_at` (TIMESTAMPTZ), `weight_pct` (0–100), `status` (`upcoming`\|`survived`), `completed_at`                                               | Individual tracked assignments powering progress bars and stress calculations.     |
| **`parse_jobs`** | `id` (UUID PK), `user_id` (FK), `r2_object_key` (UNIQUE), `original_filename`, `file_size_bytes`, `status` (`pending_upload`\|`uploaded`\|`parsing`\|`completed`\|`failed`), `extracted_items` (JSONB), `error_message`, `created_at`, `updated_at` | Tracks PDF upload, local deterministic layout parsing, and review drafts per user. |
| **`tracks`**     | `id` (UUID PK), `user_id` (FK → `users`), `r2_object_key` (UNIQUE), `title`, `artist` (nullable), `original_filename`, `file_size_bytes` (`1..15728640`), `status` (`pending_upload`\|`ready`\|`failed`), `created_at`                              | Private user-uploaded `.mp3` tracks powering the built-in MP3 player/Jukebox.      |

_Indexes:_ `(user_id, status, due_at ASC)` on `deadlines`; `(user_id, created_at DESC)` on `parse_jobs`; `(user_id, created_at DESC)` on `tracks`.

---

## 3. API Contracts (JSON / REST)

All endpoints require an authenticated session cookie and validate payloads with Zod. Missing records and cross-user access always return `404`.

| Method & Endpoint                    | Request Body / Params                                       | Response (`2xx`)                                      | Notes                                                                                                                                              |
| :----------------------------------- | :---------------------------------------------------------- | :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PATCH /api/profile/handle`          | `{ username }`                                              | `200 { username }`                                    | Validates handle format; returns `409` if taken.                                                                                                   |
| `PATCH /api/profile/mood`            | `{ moodEmoji: string \| null }`                             | `200 { moodEmoji }`                                   | Strictly allowlisted mood emoji (or `null` to clear). Persisted on `users.mood_emoji`.                                                             |
| `PATCH /api/profile/theme`           | `{ preset }`                                                | `200 { themeConfig }`                                 | Strictly allowlisted Aero/Metalheart/Prism skin preset.                                                                                            |
| `POST /api/syllabi/presign`          | `{ filename, contentType, sizeBytes }`                      | `201 { jobId, uploadUrl, requiredHeaders, ... }`      | Enforces `application/pdf`, `<= 10MB`, 5 jobs/hr per user; creates `parse_jobs` row (`pending_upload`).                                            |
| `PUT /api/syllabi/:jobId/upload`     | Raw PDF body (`application/pdf`, dev local adapter only)    | `200 { jobId, status: "uploaded" }`                   | Disabled (`404`) in production or when R2 is configured. Verifies `%PDF-` magic bytes and size cap.                                                |
| `POST /api/syllabi/:jobId/parse`     | Path param `jobId`                                          | `200 { job }`                                         | Verifies `%PDF-` magic bytes, extracts positional layout via `unpdf`, runs deterministic deadline/table parser (no AI API), saves final job state. |
| `GET /api/syllabi/:jobId`            | Path param `jobId`                                          | `200 { job }`                                         | Returns user-scoped job status and `extractedItems` (omits `userId` and `r2ObjectKey`).                                                            |
| `GET /api/tracks`                    | None                                                        | `200 { tracks[] }`                                    | Returns `ready` tracks owned by the user (omits `userId` and `r2ObjectKey`).                                                                       |
| `POST /api/tracks/presign`           | `{ filename, title?, artist?, contentType, sizeBytes }`     | `201 { trackId, uploadUrl, requiredHeaders, ... }`    | Enforces `audio/mpeg`, `<= 15MB`, max 20 tracks/user, burst rate limit; creates `tracks` row (`pending_upload`).                                   |
| `PUT /api/tracks/:trackId/upload`    | Raw MP3 body (`audio/mpeg`, dev local adapter only)         | `200 { track }`                                       | Disabled (`404`) in production or when R2 is configured. Verifies MP3 magic bytes & size cap; marks `ready`.                                       |
| `POST /api/tracks/:trackId/complete` | Path param `trackId`                                        | `200 { track }`                                       | Verifies object exists in private storage, checks MP3 magic bytes & size cap, marks `ready` (or `failed` with `400`).                              |
| `GET /api/tracks/:trackId/stream`    | Path param `trackId`, optional `Range` header               | `302` presigned GET (R2/Neon) or `200/206 audio/mpeg` | Auth-scoped stream with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. Supports seeking.                                |
| `DELETE /api/tracks/:trackId`        | Path param `trackId`                                        | `204 No Content`                                      | Hard-deletes track row scoped by `userId` and best-effort deletes object from storage.                                                             |
| `GET /api/courses`                   | None                                                        | `200 { courses[] }`                                   | Returns courses owned by the authenticated user (omits `userId` and `syllabusKey`).                                                                |
| `POST /api/deadlines/batch`          | `{ items: [{ courseId, title, type, dueAt, weightPct }] }`  | `201 { createdCount, deadlines[] }`                   | 1–50 reviewed items; verifies `courseId` ownership per item and inserts atomically in a transaction.                                               |
| `GET /api/deadlines`                 | Query: `?status=upcoming\|survived`                         | `200 { deadlines[], mood, stressPct }`                | Returns sorted items + computed mood state.                                                                                                        |
| `PATCH /api/deadlines/:id`           | `{ title?, type?, dueAt?, weightPct?, courseId?, status? }` | `200 { deadline }`                                    | Updates editable deadline fields and/or toggles `upcoming` ↔ `survived`.                                                                           |
| `DELETE /api/deadlines/:id`          | Path param `id`                                             | `204 No Content`                                      | Hard-deletes a deadline owned by the user.                                                                                                         |
| `GET /api/calendar/export.ics`       | None                                                        | `200 text/calendar`                                   | Streams `.ics` file for all `upcoming` items.                                                                                                      |

---

## 4. Explicit Guardrails & Non-Goals (v1.1)

To ship a rock-solid, secure personal study hub without scope creep or legal/security risk:

- **No Custom User CSS/HTML Injection:** Themes and mood emojis are strictly constrained to allowlisted JSON tokens (skin preset IDs, curated mood emoji list) to eliminate XSS vectors.
- **Private User-Scoped Audio Only:** MP3 uploads are strictly private to the uploading user (no public sharing URLs, no music catalog redistribution, no anonymous streaming). Only `audio/mpeg` files passing MP3 header verification (`ID3` or valid MPEG Layer III frame sync) up to `15 MB` and `20 tracks/user` are accepted.
- **No Two-Way Calendar Sync:** v1.1 supports one-way `.ics` export only; Google/Apple Calendar OAuth two-way sync is deferred.
- **No LMS Scraping (Canvas / Blackboard):** Data enters via PDF syllabus upload or manual entry only.
- **No Social Feed / Top 8 Buddies in v1.1:** Focuses strictly on single-player reliability first; `.edu` friend graphs and shared study rooms ship in a future release.
