> **⚠️ Arsip / tidak berlaku lagi (11 Des 2026).** Laporan ini menjelaskan rencana Supabase Auth + Telegram yang tidak pernah tersambung ke kode login yang berjalan, dan seluruh integrasi Telegram sudah dihapus. Lihat **[REVISI_REPORT.md](REVISI_REPORT.md)** untuk kondisi terbaru.

# DOTS — Audit Report, Implementation & Test Evidence (2026-12-09)

Scope: the uploaded `dots-nextjs-v3.zip` (Next.js 15.5.29 App Router, React 19, PostgreSQL via `pg`, Vercel).
All results below come from commands actually run in a local Linux container. **Nothing was deployed, pushed, or
executed against the real Supabase project, Telegram bot, or Vercel account**, and no SecurityHeaders.com scan was run.

---

## 1. What the original project actually was (key finding)

The request assumed "Supabase Authentication" was already in use. **It was not.** The original app:
- talked to Supabase **only as a Postgres database** (`pg` + `DATABASE_URL`); no `@supabase/*` package existed;
- issued its **own HS256 JWT sessions** (`jose`, `AUTH_SECRET`), i.e. exactly the "custom JWT authentication system" the brief forbids;
- generated its **own OTP** (`HMAC(AUTH_SECRET, uid|nonce)`) and used a pinned Telegram message as state.

So "use Supabase Auth as the OTP authority" meant replacing the session + OTP layer, not configuring an existing one.
Data access (documents, history, master data) was deliberately **kept** on `pg` to avoid rewriting working business logic.

## 2. Previously reported errors — what I could and could not confirm

| Reported error | Finding in this codebase |
|---|---|
| `newNonce is not exported from ./telegram` | **Not reproducible** in this zip: `newNonce` was exported and imported correctly. Likely an older revision, or a `telegram.ts` file next to a `telegram/` folder. Now moot: the module was rewritten, one `src/server/telegram.ts`, no folder of the same name. |
| Telegram webhook 404 | Route file was in the correct place (`src/app/api/telegram/webhook/route.ts`). A production 404 therefore points at the deployment (old build, wrong project/branch, or wrong URL registered). New `tg:webhook set` pre-flights the URL and refuses on 404. Verified locally: `GET` → 405, unsigned `POST` → 401 (route exists). |
| Vercel production 404 | Cannot verify without Vercel access. Build output lists all routes; no `vercel.json`/`output` misconfiguration found. Check the project's Root Directory = `dots-nextjs` if the repo root is one level up. |
| Hydration mismatches | None observed: real Chromium run over login + 13 pages reported 0 hydration errors (`suppressHydrationWarning` on `<html>` for the theme script was already present). |
| Server-side auth errors / DB connection | `AUTH_SECRET` missing in prod made the old app throw on every request (fail-closed). That variable no longer exists. DB SSL handling in `pgConfig.ts` is sound (unchanged). |
| Env var problems | Inventory rewritten in `.env.example` with Vercel vs Edge-Function placement; removed variables listed in DEPLOYMENT.md §5. |

## 3. Vulnerabilities found in the original code

| # | Severity | Issue | Fix |
|---|---|---|---|
| V1 | **High** | **Silent 2FA downgrade**: if `TELEGRAM_BOT_TOKEN`/`USERNAME` were absent in production, OTP fell back to the static `OTP_DEMO_CODE` (`123456`) — login became password-only with a public code. | Demo OTP removed entirely. OTP is always Supabase Auth; if delivery isn't possible login fails closed with a clear message. |
| V2 | **High** | OTP attempt counter lived **inside the pre-OTP cookie**; replaying the original cookie reset it to 0. Only an in-memory limiter (per serverless instance) remained. | Attempts counted atomically in `auth_challenges` (DB). Tested: replaying the challenge cookie does not reset attempts. |
| V3 | **High** | All rate limits were **in-memory `Map`s** → ineffective across Vercel instances/cold starts. | Postgres-backed fixed-window limiter (`rate_limits`, hashed keys). |
| V4 | Medium | Sessions were self-issued JWTs, **not revocable**; logout only deleted the cookie (stolen token valid 8 h). | Supabase sessions; logout revokes the refresh token; every request re-validated with `getUser()`. Tested: old cookies → 401 after logout. |
| V5 | Medium | One secret (`AUTH_SECRET`) both signed sessions **and** derived OTPs → a single leak = forge sessions and OTPs. | Removed; OTPs are generated/verified by Supabase. |
| V6 | Medium | Browser roles `anon`/`authenticated` still held table **GRANTs** on all tables (RLS without policies did deny, but one mistaken policy would expose password hashes). | Migration revokes them (non-destructive, reversible). |
| V7 | Medium | Linking relied on a pinned chat message as state; concurrent logins and pin races could deliver an OTP for the wrong attempt. | Replaced by DB-backed one-time codes and Supabase OTPs. |
| V8 | Low | `style-src 'unsafe-inline'` for all styles. | `style-src 'self' 'nonce-…'` + `style-src-attr 'unsafe-inline'` only. |
| V9 | Low | No CSP on API responses. | `default-src 'none'` CSP for `/api/*`. |
| V10 | Low | Telegram calls had **no timeout**; webhook had no body limit, no de-dup; all errors returned 200 (lost updates on DB outage). | 8 s timeout, 64 KB limit, `update_id` de-dup, 500 on infra errors with de-dup rollback. |
| V11 | Low | Bcrypt dummy hash for unknown users was fine, but successful logins while locked were allowed after 3 failures in some paths. | Lock also applies to correct passwords while active (tested). |
| V12 | Info | `/api/reset` + `ALLOW_RESET=true` TRUNCATEs `users` (cascade wipes Telegram links and real phones). | Unchanged feature (env-gated, default off); documented. |

## 4. Deliberate deviations from the brief (and why)

1. **`signInWithOtp`/`verifyOtp` are called by the Next.js server, not the browser.** If the browser chose the phone,
   anyone could trigger OTP messages to any registered number and probe which numbers exist. Server-side calls bind
   the OTP to the account that just passed the password step, keep CSP `connect-src 'self'`, and let the Supabase
   cookies be **HttpOnly**. The OTP is still generated, sent (via hook) and verified **only** by Supabase.
2. **Password stays as step 1.** The brief's flow (phone → OTP) has a chicken-and-egg problem: linking requires being
   logged in, but logging in requires a linked Telegram. It would also make possession of Telegram the single factor.
3. **`camera=(self)`, not `camera=()`** — the QR / evidence photo / face scan features need the camera.
4. **`style-src-attr 'unsafe-inline'` kept** — React SSR `style={{}}` attributes; style attributes cannot run script.
5. **`middleware.ts`, not `proxy.ts`** — `proxy.ts` is Next.js 16; installed version is 15.5.29.
6. **First link is trust-on-first-use**, hardened with Telegram-verified phone matching (see §15).

## 5. Created files

```
AUDIT_REPORT.md                       DEPLOYMENT.md
supabase/migrations/20261209000000_telegram_link_supabase_auth.sql
supabase/functions/send-sms/index.ts  supabase/config.toml.example
src/server/supabase.ts                src/server/linking.ts          src/server/telegramBot.ts
src/lib/phone.ts
src/app/api/telegram/link/route.ts    src/app/api/telegram/webhook-info/route.ts
scripts/telegram-webhook.ts           scripts/auth-sync.ts
tests/e2e.mjs  tests/browser-csp.mjs  tests/mock-services.mjs  tests/run-e2e.sh
```

## 6. Modified files

```
src/middleware.ts                      (Supabase session refresh, stricter CSP, CSRF kept)
next.config.mjs                        (API CSP, extended Permissions-Policy)
src/server/auth.ts  src/server/otp.ts  src/server/telegram.ts  src/server/rateLimit.ts  src/server/api.ts
src/app/api/auth/{login,otp,resend,logout,clear}/route.ts
src/app/api/telegram/webhook/route.ts
src/app/(app)/layout.tsx
src/components/LoginView.tsx  src/components/Shell.tsx  src/components/modals.tsx (+TelegramModal)
scripts/migrate.ts  scripts/seed.ts (message only)
package.json  package-lock.json  tsconfig.json  eslint.config.mjs  .env.example  .gitignore  README.md  SECURITY.md
```
Deleted: `src/lib/secret.ts` (custom JWT secret), `scripts/telegram-setup.ts` (replaced by `telegram-webhook.ts`).
Dependencies: + `@supabase/supabase-js`, `@supabase/ssr`, `server-only`; dev + `standardwebhooks`; − `jose`.
**Unchanged:** `db/schema.sql`, `src/server/seed.ts`, `src/server/actions.ts`, `src/server/state.ts`, all document/master
routes and all page components except the three listed above.

## 7. Final folder structure

```
dots-nextjs/
├─ AUDIT_REPORT.md  DEPLOYMENT.md  SECURITY.md  README.md  .env.example
├─ next.config.mjs  tsconfig.json  eslint.config.mjs  package.json  docker-compose.yml
├─ db/schema.sql
├─ scripts/  migrate.ts  seed.ts  set-password.ts  set-phone.ts  telegram-webhook.ts  auth-sync.ts  copy-mediapipe.mjs
├─ supabase/
│  ├─ config.toml.example
│  ├─ migrations/20261209000000_telegram_link_supabase_auth.sql
│  └─ functions/send-sms/index.ts
├─ tests/  run-e2e.sh  e2e.mjs  browser-csp.mjs  mock-services.mjs
├─ public/models/…  (public/mediapipe/ generated at install/build)
└─ src/
   ├─ middleware.ts
   ├─ app/  layout.tsx  page.tsx  globals.css  login/page.tsx
   │  ├─ (app)/ layout.tsx dashboard registration tracking handover history report notifikasi master/{jenis,kurir}
   │  └─ api/
   │     ├─ auth/{login,otp,resend,logout,clear}/route.ts
   │     ├─ telegram/{webhook,link,webhook-info}/route.ts
   │     └─ state  notifs  reset  docs[/id[/action]]  master/[kind][/id]
   ├─ components/  AppProvider Shell LoginView modals ui charts camera ctx pages/*
   ├─ lib/  types shared icons export phone
   └─ server/  api auth supabase otp linking telegram telegramBot rateLimit db pgConfig schemas state actions seed
```

## 8–9. SQL migration, Edge Function, webhook, headers

See the files themselves (they are the source of truth):
`supabase/migrations/20261209000000_telegram_link_supabase_auth.sql`, `supabase/functions/send-sms/index.ts`,
`src/app/api/telegram/webhook/route.ts` + `src/server/telegramBot.ts` + `src/server/telegram.ts`,
`src/middleware.ts` + `next.config.mjs`. Header table: SECURITY.md §1. Env vars: `.env.example`, DEPLOYMENT.md §5.

## 14. Test results (actually executed)

Environment: Node 22.23, PostgreSQL 16 (local, with emulated Supabase roles `anon`/`authenticated`/`service_role` and
`auth.uid()`), Deno 2.9.9 running the **real** `send-sms` Edge Function, **mock** Supabase Auth/PostgREST and **mock**
Telegram API (`tests/mock-services.mjs`), Next.js **production build** (`next build && next start`), Chromium (Playwright).

| Check | Result |
|---|---|
| `npm install` | OK |
| `npm run typecheck` (`tsc --noEmit`) | 0 errors |
| `npm run lint` | 0 errors, 0 warnings |
| `npm run build` | OK, all 28 routes + middleware |
| `npm audit` | 0 vulnerabilities |
| `deno check supabase/functions/send-sms/index.ts` | OK |
| Migration on existing seeded DB, run twice | OK, idempotent; 14 documents / 9 users preserved |
| RLS (role switching in psql) | anon: denied on all tables; authenticated: sees only own `telegram_links` row; UPDATE/INSERT of chat ids denied; no access to users/codes/challenges |
| `tests/e2e.mjs` | **109 passed, 0 failed** |
| `tests/browser-csp.mjs` (real Chromium) | **13 passed, 0 failed**: full UI link + OTP login, HttpOnly cookie not readable by JS, 0 CSP violations, 0 hydration errors, 0 console errors across login + 13 pages, logout |

e2e coverage by requirement: **A** headers on pages, redirects and API (HSTS, nonce CSP, no unsafe-inline/eval in
script-src, XFO, nosniff, Referrer, Permissions, COOP/CORP, no X-Powered-By); **B** bot `/start` exact text, `/help`,
unknown command, invalid/missing secret 401, bad JSON 400, oversized 413, unsupported update ignored, group/bot
messages ignored, duplicate `update_id`; **C** valid/expired/reused/invalid/malformed code, burned after phone mismatch,
claim takeover blocked, attacker-with-password-but-other-phone blocked, Telegram already linked elsewhere, unauthenticated
& cross-site linking API, `/link` brute-force limit, audit rows; **D** linked user OTP via real Edge Function,
unlinked user (needLink, no OTP), masked/unregistered phone (409), unknown username (generic 401), valid, incorrect,
expired, reused OTP, lockout after 3, cookie replay, resend cooldown + resend after 60 s, Telegram delivery failure (502 +
audit), Supabase Auth error (429), plaintext OTP absent from all DOTS tables; **E** RLS (psql), session works, role
permissions (penerima 403 on create/reset/diagnostics, sees only own docs, redirected from admin pages), forged cookie;
**F** (locally) API availability, webhook availability, login/logout, session persistence, protected pages.
Hook-specific: unsigned 401, forged 401, stale (>5 min) 401, invalid payload 400, unknown user 400, phone mismatch 400.

Raw output: `test-evidence/e2e-output.txt` (+ screenshots) in the delivered zip.

### Failures encountered during testing and how they were resolved

| What failed | Why | Fix / file |
|---|---|---|
| 30 linking/OTP tests in run 1 | The suite itself sent >5 `/link` from one Telegram id and tripped the (correct) per-user limiter | Test resets that budget per attempt and asserts the limiter separately (`tests/e2e.mjs`) |
| 52 tests in run 2 | A stale `next-server` from run 1 survived (`npx` wrapper killed, child not) and served old secrets | Runner starts `next` directly and refuses if port 3100 is busy (`tests/run-e2e.sh`) |
| Browser: admin pages all landed on /dashboard | `next start -H 127.0.0.1` reports `req.url` as `localhost`; redirects moved the browser to another origin → separate cookie jar. Test artefact (Vercel uses the real Host) | Browser test uses `http://localhost:3100` (`tests/browser-csp.mjs`) |
| Hand-written bcrypt dummy hash | Not a valid hash → would break constant-time behaviour for unknown users | Replaced with a real generated hash (`src/app/api/auth/login/route.ts`) |

## 15. NOT tested / remaining known issues

1. **No real Supabase, Telegram or Vercel run.** Supabase Auth and Telegram were mocked; their real error codes/status
   for hook failures may differ slightly from the mock (the app maps unknown errors to a generic 502, so the failure mode
   is safe, but the message may be less specific). **Verify with DEPLOYMENT.md §8.**
2. **No SecurityHeaders.com scan** — the site isn't deployed from here. No grade is claimed. Expected to be A or A+
   given the headers present; `style-src-attr 'unsafe-inline'` is the one directive a scanner might comment on.
3. **Camera flows** (QR scan, evidence photo, MediaPipe face detection) were not exercised in the browser test. Static
   scan of bundles found no dynamic `<style>` injection from MediaPipe/jsQR, but test them on a phone after deploy.
4. **Trust on first use**: the first Telegram link is authorized by password + Telegram-verified phone equal to `users.hp`.
   If an attacker knows the password **and** controls that phone number's Telegram, they can link. Mitigations: change
   all `demo123` passwords, ensure `users.hp` is correct, review `telegram_link_audit`. An admin-approval step would be stronger.
5. **Supabase SMS rate limit is project-wide** — size it for headcount or legitimate users can be blocked at peak.
6. **Middleware role** comes from `app_metadata.dots_role`, synced at each login. After an admin changes someone's role,
   page redirects follow the old role until next login — but every API and page **still authorizes with the DB role**.
7. `ALLOW_RESET=true` destroys real users, phones and Telegram links (by design of the demo feature). Keep it off.
8. Face scan = detection, not recognition; no liveness (unchanged from before).
9. Old secrets in git history (`docker-compose.yml` Postgres password, any leaked bot token) must be rotated by the owner.
