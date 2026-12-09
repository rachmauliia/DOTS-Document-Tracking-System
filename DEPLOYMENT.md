# DOTS — Deployment Guide (Supabase + Telegram + Vercel)

Nothing in this guide has been executed against your real Supabase project, Telegram bot, or Vercel account.
Every step below is **manual** and must be done by the owner. Do them **in this order**.

---

## 0. Architecture in one picture

```
Browser ──(same-origin only, CSP connect-src 'self')──► Next.js on Vercel
  1. POST /api/auth/login  (username + password, bcrypt)            ─┐
       ├─ not linked → one-time link code  (user sends /link CODE)   │ Next.js server
       └─ linked     → supabase.auth.signInWithOtp({phone})  ────────┼──► Supabase Auth
                                                                     │       │ generates OTP
                                            Send SMS Hook (signed) ◄─┼───────┘
                          supabase/functions/send-sms (Edge Function)│
                                 └─ Telegram Bot API sendMessage ────┼──► user's linked chat
  2. POST /api/auth/otp   → supabase.auth.verifyOtp() → Supabase session cookies (HttpOnly)
Telegram ──► POST /api/telegram/webhook  (X-Telegram-Bot-Api-Secret-Token)  /start /help /link
```

Two different webhooks — do not mix them up:

| | Telegram Bot webhook | Supabase Send SMS Hook |
|---|---|---|
| Called by | Telegram servers | Supabase Auth |
| URL | `https://<vercel-domain>/api/telegram/webhook` | `https://<project-ref>.supabase.co/functions/v1/send-sms` |
| Code | `src/app/api/telegram/webhook/route.ts` | `supabase/functions/send-sms/index.ts` |
| Auth | header `X-Telegram-Bot-Api-Secret-Token` = `TELEGRAM_WEBHOOK_SECRET` | Standard Webhooks signature, `SEND_SMS_HOOK_SECRET` (`v1,whsec_…`) |
| Registered with | `npm run tg:webhook -- set https://<domain>` | Supabase Dashboard → Auth → Hooks |

---

## 1. Rotate / prepare secrets

1. **Telegram token**: @BotFather → `/mybots` → `DOTS_Verification_Bot` → *API Token* → **Revoke current token** if it was
   ever pasted into chat, email, a ticket or git. Copy the new token (format `1234567890:AA…`).
2. `TELEGRAM_WEBHOOK_SECRET`: `openssl rand -hex 32`.
3. **Change every account password** (`demo123` is public in the README):
   `npm run user:password -- rina.marlina '<strong password, ≥12 chars>'`
4. **Set the real phone number of every account** (seed data uses masked numbers that can never receive an OTP):
   `npm run user:phone -- rina.marlina +6281234567890`. Phones must be unique per account.

## 2. Supabase — database migration (non-destructive)

The migration only **adds** `users.auth_user_id` and new tables; it never drops or rewrites existing data.

Option A (SQL editor): Supabase → SQL Editor → paste
`supabase/migrations/20261209000000_telegram_link_supabase_auth.sql` → Run. It is idempotent.

Option B (from your laptop, Session pooler URL in `.env.local` / `.env`): `npm run db:migrate`
(re-applies `db/schema.sql` with `IF NOT EXISTS`, then the migration).

Verify:
```sql
select relname, relrowsecurity from pg_class
 where relname in ('telegram_links','telegram_link_codes','telegram_link_audit','otp_delivery_audit',
                   'auth_challenges','rate_limits','telegram_updates') order by 1;   -- all must be true
```
Then Supabase → **Advisors → Security**: there should be no "RLS disabled" findings for `public`.

## 3. Supabase — Auth configuration (Dashboard)

Exact menu names change between Supabase releases; look for these settings:

1. **Authentication → Sign In / Providers → Phone**: enable the Phone provider.
   - SMS OTP expiry: **300** seconds. SMS OTP length: **6**.
   - An SMS provider (Twilio etc.) is **not** needed once the Send SMS Hook is enabled.
2. **Authentication → Sign In / Providers (User Signups)**: turn **off** "Allow new users to sign up".
   DOTS creates phone identities with the Admin API (service role); the app calls `signInWithOtp` with
   `shouldCreateUser: false`, so unknown phones never get an account.
3. **Authentication → Rate Limits**: set "SMS messages sent" per hour to roughly *2 × number of active users*
   (this limit is project-wide), and keep the OTP verification limit at its default or lower.
4. **Authentication → Sessions** (paid plans): optional time-box 8 h. The app *also* enforces an 8 h maximum
   via `last_sign_in_at`, so this is defence in depth.
5. **Project Settings → JWT Keys**: prefer asymmetric signing keys (lets middleware verify tokens locally).

## 4. Supabase — Edge Function + Send SMS Hook

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase functions deploy send-sms --no-verify-jwt
```
`--no-verify-jwt` is required: Supabase Auth authenticates to the function with the Standard Webhooks
signature, not with a user JWT. The function rejects any unsigned/forged/stale request (tested).

1. Supabase → **Authentication → Hooks → Add hook → Send SMS hook** → type **HTTPS** →
   URL `https://<project-ref>.supabase.co/functions/v1/send-sms` → **Generate secret** → copy it (`v1,whsec_…`) → Save/enable.
2. Supabase → **Edge Functions → Secrets** (or CLI):
   ```bash
   npx supabase secrets set SEND_SMS_HOOK_SECRET='v1,whsec_...' TELEGRAM_BOT_TOKEN='1234567890:AA...'
   ```
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically — do not set them.
3. Check: Edge Functions → send-sms → Logs should show `401 Invalid signature` if you `curl -X POST` it without a signature.

## 5. Vercel — environment variables

Vercel → Project → Settings → Environment Variables. Tick the environments exactly as below.

| Variable | Production | Preview | Development | Notes |
|---|---|---|---|---|
| `DATABASE_URL` | ✅ prod DB (Transaction pooler :6543) | ✅ **separate** DB/branch recommended | ✅ | server only |
| `DATABASE_CA_CERT` | recommended | recommended | optional | server only |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | ✅ (preview project) | ✅ | inlined at build → redeploy after change |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | ✅ | ✅ | public by design, but only used server-side |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | ✅ (preview project only) | ✅ | **never** `NEXT_PUBLIC_`; mark *Sensitive* |
| `TELEGRAM_BOT_TOKEN` | ✅ | ⚠ only a **different test bot** | optional | mark *Sensitive* |
| `TELEGRAM_BOT_USERNAME` | `DOTS_Verification_Bot` | test bot name | – | |
| `TELEGRAM_WEBHOOK_SECRET` | ✅ | ✅ (different value) | optional | mark *Sensitive* |
| `TELEGRAM_LINK_REQUIRE_PHONE_MATCH` | `true` | `true` | `true` | |
| `SHOW_DEMO_LOGIN` / `ALLOW_RESET` | **unset/false** | optional | optional | `ALLOW_RESET` wipes ALL data incl. Telegram links |

Why a separate bot for Preview: **a Telegram bot has exactly one webhook URL**. If a preview deployment
registers the production bot's webhook, production linking stops working.

Removed variables (delete them from Vercel if present): `AUTH_SECRET`, `OTP_DEMO_CODE`, `TELEGRAM_GATEWAY_TOKEN`.

## 6. Deploy

1. Push the branch / open a PR → Vercel builds a Preview. Check its build log for errors.
2. On the Preview: open `/login`, confirm the page loads and response headers are present (`curl -sI https://<preview>/login`).
3. Promote / merge to production.
4. `curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<domain>/api/telegram/webhook` → must print **401**
   (404 = route not deployed; 503 = Telegram env vars missing → add them and redeploy).

## 7. Register the Telegram webhook (after the production deploy)

With the **production** token and secret in your local `.env`:
```bash
npm run tg:webhook -- set https://<your-production-domain>
npm run tg:webhook -- info
```
`set` refuses `http://`, localhost and private IPs, pre-flights the endpoint (expects 401 without the secret),
calls `setWebhook` (allowed_updates `message`, secret_token) and `setMyCommands`. `info` prints `getWebhookInfo`.
Admins can also open `GET /api/telegram/webhook-info` while logged in.
There is no polling worker; never run `getUpdates` against this bot while the webhook is set.

## 8. Smoke test in production (manual)

1. In Telegram, send `/start` to @DOTS_Verification_Bot → the welcome text appears.
2. Log in on DOTS with username/password → "Tautkan Telegram" shows a code → send `/link CODE` → tap **Bagikan Nomor Telepon**
   → bot says "berhasil ditautkan" → click **Saya sudah menautkan, kirim kode OTP** → the OTP arrives in Telegram → enter it.
3. Supabase → Auth → Users: the user now has a phone identity; table `otp_delivery_audit` has a `sent` row.
4. Logout → `/dashboard` redirects to `/login`.
5. Test the camera flows (scan QR, foto bukti, scan wajah) on a phone — the CSP no longer allows inline `<style>` elements
   without a nonce, and these flows were not covered by the automated browser test.

## 9. SecurityHeaders.com

1. Open https://securityheaders.com, enter `https://<your-production-domain>/login`, tick **Hide results** and **Follow redirects**, Scan.
2. Expected headers: Content-Security-Policy, Strict-Transport-Security, X-Frame-Options, X-Content-Type-Options,
   Referrer-Policy, Permissions-Policy (+ COOP, CORP, X-Permitted-Cross-Domain-Policies).
3. Record the grade you actually get. The local build serves all of these headers (see test evidence), but **no external
   scan has been performed**, so no grade is claimed. If the report warns about a directive, see SECURITY.md §1.
4. HSTS `preload` is intentionally **not** set: only add it after confirming every subdomain of the registrable
   domain serves HTTPS (a `*.vercel.app` domain cannot be preloaded by you at all).

## 10. Secret rotation

| Secret | Rotate by | Downtime |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | BotFather revoke → update Vercel **and** Edge Function secret → redeploy → `tg:webhook set` | OTP/links fail until both are updated |
| `TELEGRAM_WEBHOOK_SECRET` | update Vercel → redeploy → `tg:webhook set` | bot silent between the two steps |
| `SEND_SMS_HOOK_SECRET` | Auth → Hooks → regenerate → `supabase secrets set` | OTP fails until updated |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase API keys → roll → Vercel → redeploy | provisioning of new logins fails until updated |
| DB password | Supabase → Database → reset → update `DATABASE_URL` → redeploy | app down until redeployed |

## 11. Deployment checklist

- [ ] Telegram token revoked/re-issued if it was ever exposed
- [ ] All `demo123` passwords changed; real, unique phone numbers set for every account
- [ ] Migration applied; RLS true on all 7 new tables; Security Advisor clean
- [ ] Phone provider on, OTP 300 s / 6 digits, user signups off, SMS rate limit sized
- [ ] `send-sms` deployed with `--no-verify-jwt`; hook enabled; `SEND_SMS_HOOK_SECRET` + `TELEGRAM_BOT_TOKEN` set as function secrets
- [ ] Vercel env vars set per table above; `AUTH_SECRET` / `OTP_DEMO_CODE` removed; `SHOW_DEMO_LOGIN`/`ALLOW_RESET` not true in Production
- [ ] Preview uses a separate bot (or no bot) and separate DB
- [ ] Production deployed; `POST /api/telegram/webhook` without secret → 401
- [ ] `npm run tg:webhook -- set https://<domain>` OK; `info` shows the URL and no `last_error_message`
- [ ] Manual smoke test (§8) passed, including camera flows
- [ ] SecurityHeaders.com scanned and grade recorded
- [ ] Vercel Firewall rate-limit rule on `/api/auth/*` (optional extra layer on top of the DB limiter)
