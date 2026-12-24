# DuePod Deployment Runbook

Production checklist for deploying DuePod (Next.js 16, PostgreSQL + Drizzle, Cloudflare R2, Resend, Upstash Redis) on Vercel.

---

## 1. Vercel Environment Variables

Set all variables in **Vercel Project Settings → Environment Variables** for **Production** (and Preview if testing preview deployments). Never prefix any secret with `NEXT_PUBLIC_`.

| Variable                   | Required in Prod | Notes                                                                                                                                                                         |
| :------------------------- | :--------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`             | Yes              | Managed Postgres connection string with `?sslmode=require` (see Section 2).                                                                                                   |
| `AUTH_SECRET`              | Yes              | Random HMAC secret (`openssl rand -hex 32`). Used to hash OTP codes.                                                                                                          |
| `RESEND_API_KEY`           | Yes              | Resend API key with sending access.                                                                                                                                           |
| `RESEND_FROM_EMAIL`        | Yes              | Verified sender address, e.g. `DuePod <noreply@yourdomain.com>`.                                                                                                              |
| `UPSTASH_REDIS_REST_URL`   | Yes              | Upstash Redis REST URL for sliding-window rate limiting.                                                                                                                      |
| `UPSTASH_REDIS_REST_TOKEN` | Yes              | Upstash Redis REST token.                                                                                                                                                     |
| `R2_ACCOUNT_ID`            | Yes*             | Cloudflare account ID (*or provide `R2_ENDPOINT`).                                                                                                                            |
| `R2_ACCESS_KEY_ID`         | Yes              | R2 API token access key scoped to the syllabus bucket.                                                                                                                        |
| `R2_SECRET_ACCESS_KEY`     | Yes              | R2 API token secret key.                                                                                                                                                      |
| `R2_BUCKET_NAME`           | Yes              | Private Cloudflare R2 bucket name (no public access).                                                                                                                         |
| `R2_ENDPOINT`              | Optional         | Custom HTTPS endpoint override. **Must be set at build time** on Vercel so `next.config.ts` includes its origin in the static `Content-Security-Policy` `connect-src` header. |
| `AI_API_KEY`               | Yes              | API key for OpenAI-compatible syllabus extraction provider.                                                                                                                   |
| `AI_MODEL`                 | Optional         | Defaults to `gpt-4o-mini`.                                                                                                                                                    |
| `AI_BASE_URL`              | Optional         | Defaults to `https://api.openai.com/v1`.                                                                                                                                      |

> **Note:** `LOCAL_UPLOAD_DIR` is ignored in production. `PUT /api/syllabi/[jobId]/upload` is hard-disabled (`404`) whenever `NODE_ENV === "production"` or R2 is configured.

---

## 2. Managed PostgreSQL & Drizzle Migrations

1. Provision a managed Postgres database (e.g., Neon, Supabase, or RDS) with TLS enforced.
2. **Connection string & pooling guidance:**
   - Always include `?sslmode=require` on `DATABASE_URL` (e.g., `postgres://user:pass@host/db?sslmode=require`).
   - For **Vercel runtime** (serverless), prefer your provider's **pooled** connection URL to avoid exhausting connection limits during traffic spikes.
   - If using **PgBouncer in transaction mode**, note that `postgres-js` prepared statements are incompatible with transaction pooling unless `{ prepare: false }` is configured in `src/db/index.ts` (or use a session-mode pooler).
   - For **migrations**, always run against a **direct (non-pooled)** connection URL.
3. Run the committed migrations non-interactively (no prompts):

```bash
DATABASE_URL="postgres://user:pass@direct-host/db?sslmode=require" pnpm db:migrate
```

_(When changing `src/db/schema.ts` in the future, generate a new migration locally with `pnpm db:generate` and commit the generated files under `drizzle/`.)_

---

## 3. Cloudflare R2 Bucket CORS Policy

Keep the bucket **private** (disable public bucket access). Under **R2 → Bucket → Settings → CORS Policy**, add the following JSON policy (replace `https://app.yourdomain.com` with your exact production origin):

```json
[
	{
		"AllowedOrigins": ["https://app.yourdomain.com"],
		"AllowedMethods": ["PUT"],
		"AllowedHeaders": ["Content-Type"],
		"ExposeHeaders": ["ETag"],
		"MaxAgeSeconds": 300
	}
]
```

Verify that your R2 API token has **Object Read & Write** scoped **only** to this bucket.

---

## 4. Resend Domain Verification Checklist

- [ ] Add your sending domain (e.g., `mail.yourdomain.com` or `yourdomain.com`) in the **Resend dashboard**.
- [ ] Configure all required DNS records shown by Resend:
  - **SPF** (`TXT` record)
  - **DKIM** (`TXT`/`CNAME` records)
  - **DMARC** (`TXT` record on `_dmarc.yourdomain.com`, e.g., `v=DMARC1; p=quarantine;`)
- [ ] Wait for domain status to show **Verified**.
- [ ] Set `RESEND_FROM_EMAIL` to an address on that verified domain (e.g., `DuePod <noreply@mail.yourdomain.com>`).
- [ ] Send a test OTP via the deployed app and confirm delivery (not spam) and expiration text.

---

## 5. Post-Deploy Verification

Run the standalone verification script against the live HTTPS URL (works cleanly from `bash` or `fish`):

```bash
# Quick automated checks only (no OTP prompts):
bash scripts/verify-prod.sh --unauth-only https://app.yourdomain.com

# Full interactive security suite (headers, 401 sweep, 404 dev-upload, OTP cookies, IDOR, 429):
bash scripts/verify-prod.sh https://app.yourdomain.com
```
