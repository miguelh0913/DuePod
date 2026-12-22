# DuePod — Technical Specification (v1.0)

**Summary:** DuePod is a late-2000s MP3 player–inspired syllabus parser and student deadline tracker. Students upload course syllabi (PDF) to extract deadlines and grading weights, then manage their semester through a tactile, Y2K emo pop-punk handheld UI.

**Stack:** Next.js (App Router, TypeScript), Tailwind CSS, PostgreSQL (Drizzle ORM), Redis (Upstash), Cloudflare R2, Zod.

---

## 1. Core User Flows

1. **Campus Onboarding & Auth**
   - User enters a `.edu` email address → receives a one-time magic link/OTP → verifies account.
   - User picks a handle (`xX_name_Xx`) and a validated Y2K theme preset (e.g., _Emo Dark_, _Neon Lime_, _Hot Magenta_) → lands on the MP3 Player Dashboard.
2. **Syllabus PDF Ingestion (Async)**
   - User taps **Upload PDF** → client requests a short-lived presigned URL → uploads PDF directly to Cloudflare R2.
   - Client triggers a background parse job → polls job status until `completed`.
   - User reviews and edits the extracted list of assignments, due dates, and grading weights, then confirms to save them to their active semester.
3. **MP3 Player Navigation & Deadline Survival**
   - **Mobile:** Top half renders the glossy LCD screen (**Upcoming Trauma** & **Survived**); bottom half renders the interactive click wheel. Circular touch gestures scroll the highlighted deadline; the center `SELECT / OK` button opens item details or marks it **Survived**.
   - **Desktop:** Full Winamp/MySpace-style dashboard with keyboard shortcuts (`j`/`k` to navigate, `Enter` to toggle Survived).
   - **Dynamic Mood Engine:** Stress level (`0–100%`) and Mood Badge (_Chill_ → _Sweating_ → _Full Panic!!_) recalculate automatically based on the nearest upcoming deadline and its grade weight.
4. **Calendar Export**
   - User taps `MENU` → **Export `.ics`** → browser downloads an RFC 5545 `.ics` file containing all upcoming deadlines with 24-hour reminder alarms.

---

## 2. Data Models (PostgreSQL)

| Table            | Key Columns & Constraints                                                                                                                                                                                                                           | Purpose                                                                        |
| :--------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------- |
| **`users`**      | `id` (UUID PK), `email` (UNIQUE, `.edu`), `username` (UNIQUE), `theme_config` (JSONB), `created_at`                                                                                                                                                 | Core student account and allowlisted Y2K UI theme tokens.                      |
| **`courses`**    | `id` (UUID PK), `user_id` (FK → `users`), `code` (e.g., `ORGO 201`), `professor`, `term`, `syllabus_key` (R2 key)                                                                                                                                   | Groups deadlines by class and stores the original PDF reference.               |
| **`deadlines`**  | `id` (UUID PK), `user_id` (FK), `course_id` (FK), `title`, `type` (`exam`\|`lab`\|`project`\|`quiz`), `due_at` (TIMESTAMPTZ), `weight_pct` (0–100), `status` (`upcoming`\|`survived`), `completed_at`                                               | Individual tracked assignments powering progress bars and stress calculations. |
| **`parse_jobs`** | `id` (UUID PK), `user_id` (FK), `r2_object_key` (UNIQUE), `original_filename`, `file_size_bytes`, `status` (`pending_upload`\|`uploaded`\|`parsing`\|`completed`\|`failed`), `extracted_items` (JSONB), `error_message`, `created_at`, `updated_at` | Tracks PDF upload, AI extraction, and review drafts per user.                  |

_Indexes:_ `(user_id, status, due_at ASC)` on `deadlines`; `(user_id, created_at DESC)` on `parse_jobs`.

---

## 3. API Contracts (JSON / REST)

All endpoints require an authenticated session cookie and validate payloads with Zod.

| Method & Endpoint                | Request Body / Params                                      | Response (`2xx`)                                 | Notes                                                                                                   |
| :------------------------------- | :--------------------------------------------------------- | :----------------------------------------------- | :------------------------------------------------------------------------------------------------------ |
| `POST /api/syllabi/presign`      | `{ filename, contentType, sizeBytes }`                     | `201 { jobId, uploadUrl, requiredHeaders, ... }` | Enforces `application/pdf`, `<= 10MB`, 5 jobs/hr per user; creates `parse_jobs` row (`pending_upload`). |
| `PUT /api/syllabi/:jobId/upload` | Raw PDF body (`application/pdf`, dev local adapter only)   | `200 { jobId, status: "uploaded" }`              | Disabled (`404`) in production or when R2 is configured. Verifies `%PDF-` magic bytes and size cap.     |
| `POST /api/syllabi/:jobId/parse` | Path param `jobId`                                         | `200 { job }`                                    | Verifies `%PDF-` magic bytes, extracts text, validates AI output via Zod, saves final job state.        |
| `GET /api/syllabi/:jobId`        | Path param `jobId`                                         | `200 { job }`                                    | Returns user-scoped job status and `extractedItems` (omits `userId` and `r2ObjectKey`).                 |
| `GET /api/courses`               | None                                                       | `200 { courses[] }`                              | Returns courses owned by the authenticated user (omits `userId` and `syllabusKey`).                     |
| `POST /api/deadlines/batch`      | `{ items: [{ courseId, title, type, dueAt, weightPct }] }` | `201 { createdCount, deadlines[] }`              | 1–50 reviewed items; verifies `courseId` ownership per item and inserts atomically in a transaction.    |
| `GET /api/deadlines`             | Query: `?status=upcoming\|survived`                        | `200 { deadlines[], mood, stressPct }`           | Returns sorted items + computed mood state.                                                             |
| `PATCH /api/deadlines/:id`       | `{ status }`                                               | `200 { deadline }`                               | Toggles `upcoming` ↔ `survived`.                                                                        |
| `DELETE /api/deadlines/:id`      | Path param `id`                                            | `204 No Content`                                 | Hard-deletes a deadline owned by the user.                                                              |
| `GET /api/calendar/export.ics`   | None                                                       | `200 text/calendar`                              | Streams `.ics` file for all `upcoming` items.                                                           |

---

## 4. Explicit Non-Goals (v1.0 Guardrails)

To ship a rock-solid production MVP without scope creep, the following are **explicitly out of scope** for v1.0:

- **No Custom User CSS/HTML Injection:** Themes are strictly constrained to allowlisted JSON tokens (hex presets, scanline toggle, border style) to eliminate XSS vectors.
- **No Audio Hosting or Music Streaming:** The MP3 player aesthetic is a UI shell; DuePod will not host `.mp3` files or act as a full audio player (optional Spotify embed links only).
- **No Two-Way Calendar Sync:** v1.0 supports one-way `.ics` export only; Google/Apple Calendar OAuth two-way sync is deferred to v1.1.
- **No LMS Scraping (Canvas / Blackboard):** Data enters via PDF syllabus upload or manual entry only.
- **No Social Feed / Top 8 Buddies in v1.0:** Focuses strictly on single-player reliability first; `.edu` friend graphs and shared study rooms ship in v1.1.
