// Supabase Auth "Send SMS" hook -> Telegram Bot API.
// Docs: https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook
//
// This is NOT the Telegram webhook. Supabase Auth calls this function when signInWithOtp({ phone })
// needs to deliver an OTP. Supabase generated the OTP; we only deliver it to the user's linked Telegram chat.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   SEND_SMS_HOOK_SECRET  "v1,whsec_..." generated in Auth > Hooks (Standard Webhooks secret)
//   TELEGRAM_BOT_TOKEN    same bot as the Next.js app
// Provided automatically by Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
//
// Deploy with JWT verification OFF (the hook authenticates with its Standard Webhooks signature):
//   supabase functions deploy send-sms --no-verify-jwt

import { Webhook } from 'npm:standardwebhooks@1.0.0';
import { createClient } from 'npm:@supabase/supabase-js@2';

type HookPayload = { user: { id: string; phone?: string | null }; sms: { otp: string } };

const MAX_BODY = 16 * 1024;
const TG_TIMEOUT_MS = 4000; // Supabase waits ~5 s for an HTTP hook

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
/** Error shape understood by Supabase Auth hooks. Messages are generic (shown to the end user by Auth). */
const fail = (status: number, message: string) => json({ error: { http_code: status, message } }, status);

function normPhone(p: string | null | undefined): string {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return d;
}

function parsePayload(v: unknown): HookPayload | null {
  const p = v as HookPayload;
  if (!p || typeof p !== 'object' || !p.user || !p.sms) return null;
  if (typeof p.user.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(p.user.id)) return null;
  if (typeof p.sms.otp !== 'string' || !/^\d{6,10}$/.test(p.sms.otp)) return null;
  return p;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');

  const hookSecret = Deno.env.get('SEND_SMS_HOOK_SECRET') ?? '';
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
  const sbUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const sbKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!hookSecret.startsWith('v1,whsec_') || !/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(botToken) || !sbUrl || !sbKey) {
    console.error('[send-sms] misconfigured: missing/invalid secrets');
    return fail(500, 'Verification service is not configured.');
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(413, 'Payload too large.');

  // 1. Verify the Standard Webhooks signature (webhook-id / webhook-timestamp / webhook-signature).
  //    Rejects unsigned, tampered and stale (> 5 min) requests.
  let verified: unknown;
  try {
    verified = new Webhook(hookSecret.replace('v1,whsec_', '')).verify(raw, Object.fromEntries(req.headers));
  } catch {
    return fail(401, 'Invalid signature.');
  }

  // 2. Validate payload.
  const p = parsePayload(verified);
  if (!p) return fail(400, 'Invalid payload.');
  const authUserId = p.user.id;
  const db = createClient(sbUrl, sbKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const audit = (status: string, user_id: string | null, detail: string | null = null) =>
    db.from('otp_delivery_audit').insert({ auth_user_id: authUserId, user_id, status, detail }).then(({ error }) => {
      if (error) console.error('[send-sms] audit insert failed', error.code);
    });

  // 3. Find the DOTS account and its linked Telegram chat.
  const { data: u, error: uErr } = await db.from('users').select('id, hp').eq('auth_user_id', authUserId).maybeSingle();
  if (uErr) { console.error('[send-sms] db error', uErr.code); return fail(500, 'Verification service unavailable.'); }
  if (!u) { await audit('no_account', null); return fail(400, 'Account is not registered for DOTS.'); }

  // Defence in depth: the phone Supabase is sending to must be the phone registered in DOTS.
  if (!p.user.phone || normPhone(p.user.phone) !== normPhone(u.hp)) {
    await audit('phone_mismatch', u.id);
    return fail(400, 'Phone number does not match the DOTS account.');
  }

  const { data: link, error: lErr } = await db.from('telegram_links').select('chat_id').eq('user_id', u.id).maybeSingle();
  if (lErr) { console.error('[send-sms] db error', lErr.code); return fail(500, 'Verification service unavailable.'); }
  if (!link) { await audit('no_link', u.id); return fail(400, 'Telegram is not linked. Log in on the DOTS website to link @DOTS_Verification_Bot.'); }

  // 4. Deliver through the Telegram Bot API. The OTP is never logged or stored.
  const text =
    `Kode verifikasi DOTS Anda:\n\n<b><code>${p.sms.otp}</code></b>\n\n` +
    'Berlaku 5 menit. <b>Jangan bagikan kode ini kepada siapa pun</b>, termasuk yang mengaku petugas DOTS/IT.\n' +
    'Jika Anda tidak sedang login, abaikan pesan ini dan segera ganti password Anda.';
  let ok = false, detail = '';
  try {
    // TELEGRAM_API_BASE exists only for automated tests; never set it in Supabase.
    const r = await fetch(`${Deno.env.get('TELEGRAM_API_BASE') ?? 'https://api.telegram.org'}/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: link.chat_id, text, parse_mode: 'HTML', protect_content: true }),
      signal: AbortSignal.timeout(TG_TIMEOUT_MS),
    });
    const j = await r.json().catch(() => ({}));
    ok = r.ok && j.ok === true;
    if (!ok) detail = `${r.status} ${String(j.description ?? '').slice(0, 120)}`;
  } catch (e) {
    detail = (e as Error).name === 'TimeoutError' ? 'timeout' : 'network error';
  }

  if (!ok) {
    console.error('[send-sms] telegram delivery failed', detail); // no token, no OTP
    await audit('telegram_error', u.id, detail);
    return fail(502, 'Could not deliver the code via Telegram. Make sure you have not blocked @DOTS_Verification_Bot.');
  }

  // 5. Success only after Telegram confirmed delivery.
  await audit('sent', u.id);
  return json({});
});
