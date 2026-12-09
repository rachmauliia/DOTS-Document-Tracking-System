import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { query } from './db';
import { PRE_COOKIE, HttpError, cookieOpts } from './auth';
import { supabaseAdmin, supabaseAnon } from './supabase';

/**
 * Login step 2: Supabase Auth phone OTP, delivered through the Send SMS Hook -> Telegram.
 * Supabase generates, stores and verifies the OTP. DOTS never generates or stores an OTP.
 *
 * A login challenge row (auth_challenges) binds "password verified for user X" to the OTP step:
 *   - the cookie holds a random 256-bit id; the DB holds only its SHA-256,
 *   - max 3 wrong codes (counted atomically in the DB, so it holds across serverless instances),
 *   - 60 s resend cooldown, max 3 sends, challenge lifetime 10 minutes.
 */
export const CHALLENGE_TTL_SEC = 600;
export const RESEND_COOLDOWN_SEC = 60;
export const MAX_SENDS = 3;
export const MAX_ATTEMPTS = 3;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

type DotsUser = { id: string; role: string; auth_user_id: string | null };

/**
 * Ensure the DOTS user has a Supabase Auth identity with the given phone (service role, server only).
 * Idempotent: creates it on first login, re-syncs phone / role metadata if they changed.
 */
export async function ensureAuthUser(u: DotsUser, phone: string): Promise<string> {
  const admin = supabaseAdmin().auth.admin;
  const meta = { dots_uid: u.id, dots_role: u.role };
  if (u.auth_user_id) {
    const { data, error } = await admin.getUserById(u.auth_user_id);
    if (!error && data.user) {
      const cur = data.user;
      if (cur.phone !== phone || cur.app_metadata?.dots_role !== u.role || cur.app_metadata?.dots_uid !== u.id) {
        const up = await admin.updateUserById(cur.id, { phone, phone_confirm: true, app_metadata: meta });
        if (up.error) { console.error('[auth] updateUserById', up.error.code || up.error.message); throw new HttpError(409, 'Akun verifikasi tidak dapat disinkronkan. Hubungi Admin.'); }
      }
      return cur.id;
    }
    if (error && (error as any).status !== 404) { console.error('[auth] getUserById', error.code || error.message); throw new HttpError(503, 'Layanan autentikasi sedang tidak tersedia. Coba lagi.'); }
  }
  const { data, error } = await admin.createUser({ phone, phone_confirm: true, app_metadata: meta });
  if (error || !data.user) {
    console.error('[auth] createUser', error?.code || error?.message);
    throw new HttpError(409, 'Nomor HP akun ini sudah dipakai identitas lain di sistem autentikasi. Hubungi Admin.');
  }
  await query('UPDATE users SET auth_user_id=$2 WHERE id=$1', [u.id, data.user.id]);
  return data.user.id;
}

/** Ask Supabase Auth to issue an OTP. Supabase calls the Send SMS Hook, which delivers via Telegram. */
export async function sendSupabaseOtp(phone: string) {
  const { error } = await supabaseAnon().auth.signInWithOtp({ phone: '+' + phone, options: { shouldCreateUser: false, channel: 'sms' } });
  if (!error) return;
  const code = (error as any).code || '', status = (error as any).status || 0;
  console.error('[auth] signInWithOtp', status, code); // no phone, no OTP in logs
  if (status === 429 || /rate_limit/.test(code)) throw new HttpError(429, 'Terlalu sering meminta kode. Tunggu sebentar lalu coba lagi.');
  if (code === 'otp_disabled' || code === 'phone_provider_disabled' || code === 'sms_send_failed' || code === 'hook_timeout' || status >= 500 || status === 422)
    throw new HttpError(502, 'Kode verifikasi gagal dikirim ke Telegram. Pastikan Telegram Anda sudah tertaut dan bot tidak diblokir, lalu coba lagi.');
  throw new HttpError(502, 'Kode verifikasi gagal dikirim. Coba lagi atau hubungi IT Support ext. 1234.');
}

export async function createChallenge(userId: string, authUserId: string, phone: string) {
  const id = randomBytes(32).toString('base64url');
  await query('DELETE FROM auth_challenges WHERE user_id=$1 OR expires_at < now()', [userId]); // one live challenge per user
  await query(
    `INSERT INTO auth_challenges(id_hash, user_id, auth_user_id, phone, expires_at)
     VALUES ($1,$2,$3,$4, now() + make_interval(secs => $5))`, [sha(id), userId, authUserId, phone, CHALLENGE_TTL_SEC]);
  (await cookies()).set(PRE_COOKIE, id, cookieOpts(CHALLENGE_TTL_SEC));
}

export type Challenge = { id_hash: string; user_id: string; auth_user_id: string; phone: string; attempts: number; sends: number; wait: number };

export async function readChallenge(): Promise<Challenge | null> {
  const id = (await cookies()).get(PRE_COOKIE)?.value;
  if (!id || !/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
  return (await query<Challenge>(
    `SELECT id_hash, user_id, auth_user_id::text, phone, attempts, sends,
            GREATEST(0, CEIL(EXTRACT(EPOCH FROM (last_sent_at + make_interval(secs => $2) - now()))))::int AS wait
       FROM auth_challenges WHERE id_hash=$1 AND expires_at > now()`, [sha(id), RESEND_COOLDOWN_SEC]))[0] || null;
}

/** Atomically consume one verification attempt. Returns the new attempt number, or null if exhausted. */
export async function takeAttempt(idHash: string): Promise<number | null> {
  const r = await query<{ attempts: number }>(
    'UPDATE auth_challenges SET attempts=attempts+1 WHERE id_hash=$1 AND attempts < $2 AND expires_at > now() RETURNING attempts', [idHash, MAX_ATTEMPTS]);
  return r[0]?.attempts ?? null;
}

/** Atomically reserve a resend slot (cooldown + max sends enforced in SQL). */
export async function takeResend(idHash: string): Promise<boolean> {
  const r = await query(
    `UPDATE auth_challenges SET sends=sends+1, last_sent_at=now()
      WHERE id_hash=$1 AND expires_at > now() AND sends < $2 AND last_sent_at <= now() - make_interval(secs => $3)
      RETURNING id_hash`, [idHash, MAX_SENDS, RESEND_COOLDOWN_SEC]);
  return r.length > 0;
}

export async function dropChallenge(idHash?: string) {
  if (idHash) await query('DELETE FROM auth_challenges WHERE id_hash=$1', [idHash]);
  (await cookies()).delete(PRE_COOKIE);
}
