# DOTS — Security Architecture

Current state after the Supabase Auth + Telegram OTP hardening (Dec 2026). The detailed findings, test evidence and
remaining risks are in **AUDIT_REPORT.md**; operational steps are in **DEPLOYMENT.md**.

## 1. HTTP security headers

| Header | Value | Set in |
|---|---|---|
| Content-Security-Policy (pages) | per-request nonce: `script-src 'self' 'nonce-…' 'strict-dynamic' 'wasm-unsafe-eval'`; `style-src 'self' 'nonce-…'`; `style-src-attr 'unsafe-inline'`; `default-src 'self'`; `connect-src 'self'`; `img-src 'self' data: blob:`; `object-src 'none'`; `base-uri 'self'`; `frame-ancestors 'none'`; `form-action 'self'`; `upgrade-insecure-requests` (on Vercel) | `src/middleware.ts` |
| Content-Security-Policy (`/api/*`) | `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` | `next.config.mjs` |
| Strict-Transport-Security | `max-age=63072000; includeSubDomains` (no `preload`, see DEPLOYMENT.md §9) | `next.config.mjs` |
| X-Frame-Options | `DENY` | `next.config.mjs` |
| X-Content-Type-Options | `nosniff` | `next.config.mjs` |
| Referrer-Policy | `strict-origin-when-cross-origin` | `next.config.mjs` |
| Permissions-Policy | `camera=(self)`, everything else not used → `()` | `next.config.mjs` |
| Cross-Origin-Opener-Policy / -Resource-Policy | `same-origin` | `next.config.mjs` |
| X-Permitted-Cross-Domain-Policies | `none` | `next.config.mjs` |
| X-Powered-By | removed (`poweredByHeader: false`) | `next.config.mjs` |

Each header is set in exactly one place. Design decisions:
- **No `unsafe-inline` / `unsafe-eval` for scripts in production.** `'wasm-unsafe-eval'` only allows WebAssembly
  compilation (MediaPipe face detector), not JavaScript `eval`.
- **Styles:** `<style>` elements need the nonce. `style-src-attr 'unsafe-inline'` remains because React renders
  `style={{…}}` attributes server-side; attribute styles cannot execute script. Removing it would require
  rewriting ~every component's inline styles. If SecurityHeaders.com flags it, that is the reason.
- **`camera=(self)` instead of `camera=()`:** DOTS scans QR stickers, takes evidence photos and detects faces.
  `camera=()` would break those features; `(self)` limits camera use to the DOTS origin.
- **`connect-src 'self'`:** the browser never talks to Supabase or Telegram directly.

## 2. Authentication (Supabase Auth is the session authority)

1. **Password step** (`/api/auth/login`): bcrypt check against `users.password_hash`; same message and similar timing for
   unknown users; lockout after 3 failures for 5 minutes (also blocks correct passwords while locked); per-IP limit.
2. **Telegram link check**: no link → a one-time linking code is returned (see §3). No session is created.
3. **OTP step**: the server calls `supabase.auth.signInWithOtp({ phone, shouldCreateUser:false })` for the phone
   registered in DOTS (the client never chooses the phone). Supabase generates the OTP and calls the Send SMS Hook,
   which delivers it to the linked Telegram chat. DOTS never generates or stores an OTP.
4. **Verification** (`/api/auth/otp`): `supabase.auth.verifyOtp()`; Supabase creates the session. The returned user id
   must equal the identity bound to the login challenge. Max 3 wrong codes per challenge (atomic DB counter),
   resend cooldown 60 s, max 3 sends, challenge lifetime 10 min, OTP lifetime 5 min (Supabase setting).
5. **Session**: Supabase cookies via `@supabase/ssr`, **HttpOnly**, SameSite=Lax, Secure in production. Every page/API
   call re-validates with `supabase.auth.getUser()` and re-reads the DOTS account (role) from the DB. Sessions are
   capped at 8 h since last sign-in. Logout revokes the refresh token at Supabase (tested: old cookies → 401).
6. **Provisioning**: on login the server ensures a Supabase Auth phone identity exists for the DOTS user
   (`auth.admin.createUser/updateUserById`, service role, server only) and stores `users.auth_user_id`.
   `app_metadata.dots_role` is only used by middleware for redirects; authorization always uses the DB role.

DOTS issues **no custom JWTs** (the old `jose`/`AUTH_SECRET` session system was removed).

## 3. Telegram account linking

- Code: 10 chars, 32-symbol alphabet (50 bits), `crypto.randomInt`, TTL 5 min, single use, only SHA-256 stored,
  issuing a new code invalidates older ones. Max 5 codes per user per hour.
- Generated only after the user authenticated: password step (first link) or a full session (re-link in profile → Telegram).
- Bot accepts `/link` only in **private chats** from non-bot users (`chat.id === from.id`), identifies users by the
  **numeric Telegram user id** (usernames are display-only), max 5 `/link` attempts per Telegram user per 10 min.
- A code claimed by one Telegram user cannot be used by another. A Telegram account linked to another DOTS user is refused.
- **Phone proof** (default on, `TELEGRAM_LINK_REQUIRE_PHONE_MATCH=true`): after `/link`, the user must share their own
  contact via Telegram's `request_contact` button (Telegram-verified number, `contact.user_id === from.id`), which must
  equal `users.hp`. Mismatch burns the code. This stops someone who only knows a password from linking their own Telegram.
- One DOTS user ↔ one Telegram account (both UNIQUE), all events in `telegram_link_audit`.

## 4. Webhooks

- **Telegram** `POST /api/telegram/webhook`: constant-time check of `X-Telegram-Bot-Api-Secret-Token` (401), 64 KB body
  limit (413), JSON + Zod validation, unsupported updates acknowledged and ignored, `update_id` de-duplication,
  Telegram send errors don't trigger retries, DB errors return 500 (and roll back the de-dup row) so Telegram retries.
- **Supabase Send SMS Hook** (`supabase/functions/send-sms`): Standard Webhooks signature verified with the official
  `standardwebhooks` library (rejects unsigned, forged, and >5 min old requests), payload validated, DOTS account
  looked up by auth user id, hook phone must equal the DOTS phone, delivery via Telegram with 4 s timeout and
  `protect_content`, success returned only after Telegram confirms, OTP never logged or stored, delivery audited.

## 5. Database

- Non-destructive migration (`supabase/migrations/…sql`): new tables only + `users.auth_user_id`.
- RLS enabled on every table. Browser roles (`anon`, `authenticated`) have **no** table privileges except
  `SELECT` on `telegram_links` restricted by policy to the caller's own row (via `private.dots_user_id()`,
  SECURITY DEFINER in a non-exposed schema). Nobody but the server can write a chat id. (Tested with role switching.)
- The Next.js server connects as the table owner via `DATABASE_URL`; the Edge Function uses the service role.

## 6. API hardening

Zod validation on every body; JSON only (415); 6 MB body cap (413); generic 500s; CSRF check on state-changing requests
(Origin / Sec-Fetch-Site); `Cache-Control: no-store` on `/api/*`; **distributed rate limits in PostgreSQL**
(`rate_limits`, SHA-256-hashed keys) — they hold across Vercel instances, unlike the previous in-memory Map.

| Limit | Value |
|---|---|
| login per IP | 20 / 10 min |
| failed logins per username | lock after 3, 5 min |
| OTP sends per user (incl. resend) | 5 / hour (+ Supabase project limit) |
| OTP verify per IP | 15 / 10 min; per challenge 3 attempts |
| resend | 60 s cooldown, 3 per challenge |
| link codes per user | 5 / hour |
| `/link` per Telegram user | 5 / 10 min |

## 7. Known limitations (honest)

See AUDIT_REPORT.md §15. In short: no external SecurityHeaders.com scan or real Supabase/Telegram test has been run
from here; face scan is detection not recognition; `style-src-attr 'unsafe-inline'` remains; first-time linking
trusts the password + Telegram-verified phone (TOFU), so weak/shared passwords and wrong phone numbers in `users.hp`
are the main residual risk.
