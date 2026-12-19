# AGENTS.md — DuePod

## 1. Folder Structure & Architectural Boundaries

```text
src/
├── app/                  # Next.js App Router pages, layouts, and API route handlers
│   ├── (auth)/           # Public auth routes (.edu magic link / OTP)
│   ├── (app)/            # Authenticated MP3 player dashboard & views
│   └── api/              # Thin REST handlers (validate -> call service -> return JSON)
├── components/
│   ├── ui/               # Reusable Y2K primitives (buttons, progress bars, badges)
│   └── mp3/              # Handheld shell, click wheel gestures, LCD screen views
├── db/
│   ├── schema.ts         # Drizzle ORM PostgreSQL schema (single source of truth)
│   └── index.ts          # Database client export
├── lib/                  # Pure utilities & external clients (r2, redis, ics, mood-engine)
└── services/             # Business logic & DB queries (deadlines, syllabus, auth)
```

### Boundaries
- **API routes (`src/app/api/**`)** must stay thin: authenticate, validate input with Zod, call a `src/services/*` function, and return a typed response. Never put raw Drizzle queries in route handlers.
- **Client components (`"use client"`)** must never import from `src/db/*`, `src/services/*`, or server-only env vars.
- **Database access** is restricted to `src/services/*` and `src/db/*`.
- **Theme safety:** User themes are strictly allowlisted JSON tokens validated by Zod. Never render raw user-supplied CSS or HTML.

## 2. Code Style & Banned Patterns

- **TypeScript strict mode** is mandatory across all files.
- **No `any`:** Use `unknown` with Zod parsing or explicit types. Never use `@ts-ignore` or `@ts-expect-error` without a linked issue.
- **No silent `catch` blocks:** Every `catch (err)` must log structured context (e.g., to Sentry/logger) and either rethrow or return a typed error response.
- **No raw SQL string interpolation:** Always use Drizzle query builders or parameterized `sql` templates.
- **No client-side secrets:** Only variables prefixed with `NEXT_PUBLIC_` may be referenced in client components.
- **Server-authoritative time:** Compute deadline urgency and mood states from UTC `TIMESTAMPTZ` values; never trust client clocks for rate limits or job states.
- **Naming:** `kebab-case` for files/folders, `PascalCase` for React components/types, `camelCase` for functions/variables.

## 3. Exact CLI Commands

Use `pnpm` exclusively. Run typecheck, lint, and tests before marking any task complete.

```bash
# Install dependencies
pnpm install

# Development server
pnpm dev

# Production build
pnpm build

# Linting & formatting
pnpm lint
pnpm format:check

# Typechecking
pnpm typecheck          # tsc --noEmit

# Unit & integration tests (Vitest)
pnpm test               # run all tests once
pnpm test:watch         # watch mode

# Database (Drizzle Kit)
pnpm db:generate        # generate SQL migrations from src/db/schema.ts
pnpm db:migrate         # apply migrations
```

## 4. Preferred Libraries

Do **not** install new dependencies without explicit approval. Use these approved packages:

- **Framework & Styling:** `next` (App Router), `react`, `tailwindcss`, `clsx`, `tailwind-merge`
- **UI Primitives & Icons:** `@radix-ui/react-*`, `lucide-react`
- **Validation:** `zod` (for API payloads, env vars, and `theme_config`)
- **Database & Cache:** `drizzle-orm`, `postgres`, `@upstash/redis`, `@upstash/ratelimit`
- **Storage & Uploads:** `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` (for Cloudflare R2)
- **Date & Calendar:** `date-fns`, `ics` (for RFC 5545 `.ics` export)
- **Testing & Observability:** `vitest`, `@testing-library/react`, `@sentry/nextjs`