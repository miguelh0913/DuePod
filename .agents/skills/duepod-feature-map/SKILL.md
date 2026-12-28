---
name: duepod-feature-map
description: >-
  Spatial UI and codebase feature map for DuePod. Use this skill whenever the user
  refers informally to a UI area or control (e.g., "upper left thingy", "top bar",
  "mini player", "little emoji button", "bottom wheel", "skin buttons"), asks where
  a feature lives, or whenever adding, renaming, moving, or removing any UI feature,
  view, control, API route, or PWA asset so the map stays up to date.
---

# DuePod Feature Map

Living spatial map connecting what appears on screen (desktop & mobile) to exact components, hooks, styles, and API routes. **Update this file in the same change whenever a feature, UI region, control, view, API route, or PWA asset is added, moved, renamed, or removed.**

---

## 1. Desktop Layout Wireframe (`md:` and up)

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ [TITLE BAR]  [Pod] DuePod v1.1 — [archive_name.rar]         [?] [_] [□] [×] │
├────────────────────────────────────────────────────────────────────────────┤
│ [MENU BAR]   File  View  Music  Export  Help      C:\Users\{handle}\DuePod\│
├────────────────────────────────────────────────────────────────────────────┤
│ [TOOLBAR]    [Shame] [Fame] [Class] [PDF] [MP3] [.ICS]    [DIR: /view/...] │
├────────────────────────────────────────────────────────────────────────────┤
│ [HELP BANNER - collapsible, toggled by "?" or "Help"]                      │
├─────────────────────────┬──────────────────────────────────────────────────┤
│ SIDEBAR (268px, <aside>)│ MAIN LCD VIEWPORT (<main class="duepod-lcd">)    │
│ ┌─────────────────────┐ │                                                  │
│ │ ★ PROFILE ★ ●ONLINE │ │ Renders active view:                             │
│ │ [Icon] handle [😀]  │ │   • shame    → WallOfShameView                   │
│ │        email        │ │   • fame     → HallOfFameView                    │
│ │  Mood: ...  [Edit]  │ │   • courses  → CoursesPanel                      │
│ │  [Stress progress]  │ │   • syllabus → SyllabusUploader                  │
│ ├─────────────────────┤ │   • jukebox  → JukeboxView                       │
│ │ ★ ARCHIVES (<nav>)  │ │                                                  │
│ │  Wall of Shame  [N] │ │ Also shows mobile-only auth/theme error banners  │
│ │  Hall of Fame   [N] │ │ and shared data error/notice banners at top.     │
│ │  Courses        [N] │ │                                                  │
│ │  Syllabus PDF       │ │                                                  │
│ │  Jukebox        [N] │ │                                                  │
│ ├─────────────────────┤ │                                                  │
│ │ AUDIO DECK (mini)   │ │                                                  │
│ │  Jukebox (N)        │ │                                                  │
│ │  LCD track + EQ     │ │                                                  │
│ │  time + seek bar    │ │                                                  │
│ │  |◀  ▶/❚❚  ■  ▶| RPT│ │                                                  │
│ │  Vol slider    SHF  │ │                                                  │
│ ├─────────────────────┤ │                                                  │
│ │ SKIN PRESET         │ │                                                  │
│ │ [AERO][MINT][ROSE]  │ │                                                  │
│ │ [NIGHT][MORE] (5col)│ │                                                  │
│ │ [Export .ics][SignO]│ │                                                  │
│ └─────────────────────┘ │                                                  │
├─────────────────────────┴──────────────────────────────────────────────────┤
│ [STATUS BAR]  [N upcoming] [N survived] [Mood: X (%)] [♫ Playing...] [●ON] │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Mobile Layout Wireframe (`< md`)

```text
┌────────────────────────────────────────────────────────┐
│ [TITLE BAR]  [Pod] DuePod v1.1 — [archive.rar][?] [×]  │
├────────────────────────────────────────────────────────┤
│ [TOP HEADER]  ● handle [😀] [4+More swatches][.ICS][Out]│
│               (inline handle edit form appears here)   │
│               [Shame][Fame][Class][PDF][MP3] (5-col)   │
├────────────────────────────────────────────────────────┤
│ [LCD SCREEN]  Scrollable <main class="duepod-lcd">     │
│               Active view (same 5 views as desktop)    │
├────────────────────────────────────────────────────────┤
│ [NOW PLAYING] [▶/❚❚] Track title & time         [▶|]   │
├────────────────────────────────────────────────────────┤
│                 ┌─────────────────┐                    │
│                 │      MENU       │  (cycles views)    │
│    ClickWheel   │  ◀◀   [OK]  ▶▶  │  (step / toggle)   │
│                 │   FAME / SHAME  │  (flip view)       │
│                 └─────────────────┘                    │
└────────────────────────────────────────────────────────┘
```

---

## 3. "What You Might Call It" Quick Lookup

| Informal phrasing | Actual UI element | File | Notes |
| :--- | :--- | :--- | :--- |
| "upper left thingy" / "window title" / "app title" | **Title Bar** (`DuePod v1.1 — [archive.rar]`) | `src/components/deadline-tracker.tsx` (`win-titlebar`) | Shows `DuePodLogoIcon` (IP-safe mini MP3 player pod) + current view's `archiveName`. |
| "upper left card" / "profile box" / "online now box" | **MySpace Profile Box** (`★ Profile ★`, `Online Now`, handle, email, mood, stress bar) | `src/components/deadline-tracker.tsx` (`section[aria-label="Profile"]`) | Contains `MoodEmojiPicker`, inline handle editor, and sidebar stress `<progress>`. |
| "little emoji button next to my name" | **MoodEmojiPicker** | `src/components/mood-emoji-picker.tsx` | Allowlisted emojis defined in `src/lib/mood/emojis.ts`. Saves via `PATCH /api/profile/mood`. |
| "little green dot" | **Online Indicator** (`duepod-online-dot`) | `src/app/globals.css`, `src/components/deadline-tracker.tsx` | Cosmetic presence pip on profile card, mobile header, and status bar. |
| "edit name" / "handle editor" | **Handle Edit Form** (`xX_name_Xx`) | `src/components/deadline-tracker.tsx` | Saves via `PATCH /api/profile/handle`. Inline form under profile (desktop) or top header (mobile). |
| "stress meter" / "battery bar" / "panic bar" | **Dynamic Stress Meter** (`duepod-battery`) | `src/components/deadline-tracker.tsx`, `src/lib/mood/engine.ts` | Computed from upcoming deadlines + weights (`Chill` / `Sweating` / `Full Panic!!`). |
| "upper right buttons" / "question mark" / "X button" | **Window Caption Controls** (`?`, `_`, `□`, `×`) | `src/components/deadline-tracker.tsx` (`win-caption-btn`) | Only `?` is interactive (toggles help banner); `_`, `□`, `×` are decorative WinRAR chrome. |
| "menu bar" (`File View Music Export Help`) | **Desktop WinRAR Menu Bar** | `src/components/deadline-tracker.tsx` | Shortcuts to `shame`, `fame`, `jukebox`, `CalendarFeedModal`, and help banner. Shows `C:\Users\{handle}\DuePod\`. |
| "top toolbar" / "chunky buttons" / "address bar" | **Desktop WinRAR Toolbar & DIR Bar** | `src/components/deadline-tracker.tsx` | View buttons + `.ICS` (`CalendarFeedModal`) + sunken `DIR: /{view}/{archiveName}` readout. |
| "left nav" / "folder list" / "archives list" | **Archive Folder Navigation** (`★ Archives`) | `src/components/deadline-tracker.tsx` (`nav[aria-label="DuePod views"]`) | Lists all 5 views with live count pills (hidden on `syllabus`). |
| "mini player" / "sidebar music box" / "audio deck" / "pomodoro timer" | **SidebarAudioDeck** | `src/components/audio-deck.tsx`, `src/components/use-pomodoro.ts`, `src/lib/pomodoro.ts` | Persistent LCD track readout, EQ bars, seek/transport/volume, and collapsible 25/5 or 50/10 Pomodoro timer (localStorage + Web Audio chime + tab title). |
| "mobile player bar" / "bar above the wheel" | **MobileNowPlayingBar** | `src/components/audio-deck.tsx` | Compact docked bar with play/pause, track title/time (opens Jukebox), active Pomodoro pill, and next button. |
| "theme buttons" / "skin swatches" / "color squares" / "more skins" | **Skin Preset Switcher & SkinLibraryModal** (4 quick-picks + `More` → 12-theme grid) | `src/components/deadline-tracker.tsx`, `src/components/skin-library-modal.tsx`, `src/lib/theme/presets.ts`, `src/app/globals.css` | Frutiger Aero, Metalheart chrome, and Glass & Prism skins saved via `PATCH /api/profile/theme`. Sets `data-theme` on root in `app-shell.tsx`. |
| "bottom bar" / "footer strip" | **Desktop WinRAR Status Bar** | `src/components/deadline-tracker.tsx` (`<footer>`) | Sunken panes: upcoming count, survived count, Mood %, playing track, `ONLINE`. |
| "calendar popup" / "live feed" / ".ics button" | **CalendarFeedModal** | `src/components/calendar-feed-modal.tsx`, `src/lib/calendar/repository.ts` | Static `.ics` download + revocable SHA-256-hashed live `webcal://` / `https://` feed. |
| "undo popup" / "undo toast" | **5-Second Undo Toast** (`duepod-undo-toast`) | `src/components/deadline-tracker.tsx`, `src/components/use-duepod-data.ts` | Viewport-fixed toast outside `.win-window` for delayed delete and status-toggle Undo. |
| "round wheel" / "iPod wheel" / "click wheel" | **ClickWheel** | `src/components/click-wheel.tsx` | Mobile-only rotary scrub (`computeWheelStep`), `MENU`, `◀◀`, `▶▶`, center `OK`, bottom `FAME`/`SHAME` toggle. |
| "login screen" / "email OTP box" | **AuthPanel** | `src/components/auth-panel.tsx` | 2-step `.edu` email → 6-digit OTP verification (`POST /api/auth/request` & `/verify`). |
| "loading screen" | **AppShell Loading Window** | `src/components/app-shell.tsx` | Shown while `GET /api/auth/me` checks session. |
| "retro icons" / "folder/disc/floppy icons" / "logo icon" | **DuePodLogoIcon & Retro SVG Icons** | `src/components/retro-icons.tsx` | Original mini MP3 player pod logo + shared icon set used across chrome, nav, and views. |

---

## 4. Main Views (`src/lib/ui/duepod-view.ts`)

| View key | Label / Short | Archive name | Component | Primary Hook / API |
| :--- | :--- | :--- | :--- | :--- |
| `shame` | Wall of Shame / `Shame` | `upcoming_trauma.rar` | `src/components/wall-of-shame-view.tsx` | `use-duepod-data.ts` → `GET/POST /api/deadlines`, `PATCH/DELETE /api/deadlines/[id]` (inline Edit, `e` shortcut, 5s Undo toast) |
| `fame` | Hall of Fame / `Fame` | `survived_trophies.rar` | `src/components/hall-of-fame-view.tsx` | `use-duepod-data.ts` → `PATCH/DELETE /api/deadlines/[id]` (5s Undo toast) |
| `courses` | Courses / `Class` | `courses_dir` | `src/components/courses-panel.tsx` | `use-duepod-data.ts` → `GET/POST /api/courses`, `PATCH/DELETE /api/courses/[id]` (segmented syllabus weight bar via `src/lib/deadlines/weights.ts`) |
| `syllabus` | Syllabus PDF / `PDF` | `import_syllabus.pdf` | `src/components/syllabus-uploader.tsx` | `POST /api/syllabi/presign`, `POST /api/syllabi/[jobId]/parse`, `GET /api/syllabi/[jobId]`, `POST /api/deadlines/batch` |
| `jukebox` | Jukebox / `MP3` | `my_playlist.m3u` | `src/components/jukebox-view.tsx` | `use-audio-player.ts` → `GET /api/tracks`, `POST /api/tracks/presign`, `POST /api/tracks/[trackId]/complete`, `GET /api/tracks/[trackId]/stream`, `PATCH/DELETE /api/tracks/[trackId]` |

---

## 5. Backend, Security & PWA Surface

- **DB Schema:** `src/db/schema.ts` (`users`, `auth_tokens`, `sessions`, `courses`, `deadlines`, `parse_jobs`, `tracks`, `calendar_feeds`)
- **API Routes (`src/app/api/`):**
  - Auth: `POST /auth/request`, `POST /auth/verify`, `POST /auth/logout`, `GET /auth/me`
  - Profile: `PATCH /profile/handle`, `PATCH /profile/mood`, `PATCH /profile/theme`
  - Courses & Deadlines: `GET/POST /courses`, `PATCH/DELETE /courses/[id]`, `GET/POST /deadlines`, `PATCH/DELETE /deadlines/[id]`, `POST /deadlines/batch`
  - Calendar: `GET /calendar/export.ics`, `POST/DELETE /calendar/feed`, `GET /calendar/feed/meta`, `GET /calendar/feed/[token]`
  - Syllabi: `POST /syllabi/presign`, `GET /syllabi/[jobId]`, `POST /syllabi/[jobId]/parse`, `PUT /syllabi/[jobId]/upload` (dev-only `404` in prod)
  - Tracks: `GET /tracks`, `POST /tracks/presign`, `POST /tracks/[trackId]/complete`, `GET /tracks/[trackId]/stream`, `PATCH/DELETE /tracks/[trackId]`, `PUT /tracks/[trackId]/upload` (dev-only `404` in prod)
  - Health: `GET /health`
- **PWA Assets & Behavior:**
  - Manifest: `src/app/manifest.ts` → `/manifest.webmanifest`
  - Icons: `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png`, `public/apple-touch-icon.png`
  - Viewport / Apple Web App meta: `src/app/layout.tsx` (`viewportFit: "cover"`)
  - Safe-area classes: `.duepod-safe-shell`, `.duepod-safe-auth` in `src/app/globals.css`
  - Lock-screen / headphone controls: `navigator.mediaSession` in `src/components/use-audio-player.ts`
- **Core Server Helpers:** `src/lib/storage/r2.ts`, `src/lib/syllabi/{pdf,parser,repository,validation}.ts`, `src/lib/tracks/{mp3,repository,validation}.ts`, `src/lib/rate-limit.ts`, `src/lib/http/responses.ts`, `src/lib/security-headers.ts`, `src/lib/calendar/ics.ts`
- **Verification Script:** `scripts/verify-prod.sh`

---

## 6. How to Keep This Map Updated

When adding, moving, renaming, or removing **any** feature, UI region, view, control, API route, DB table, or PWA asset:

1. Update the **Desktop** and/or **Mobile** ASCII wireframe if layout placement changed.
2. Add/update the row in **"What You Might Call It"** using plain visual phrases a user would say.
3. Update **Main Views** if `DUEPOD_VIEWS` or view components changed.
4. Update **Backend, Security & PWA Surface** if routes, tables, helpers, or public assets changed.
5. Verify every referenced file path actually exists before finishing.
