import { handle, body } from '../../../../server/api';
import { OtpBody } from '../../../../server/schemas';
import { query } from '../../../../server/db';
import { HttpError } from '../../../../server/auth';
import { MAX_ATTEMPTS, dropChallenge, readChallenge, takeAttempt } from '../../../../server/otp';
import { supabaseServer } from '../../../../server/supabase';
import { clientIp, hit } from '../../../../server/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Step 2: verify the Supabase-generated OTP with supabase.auth.verifyOtp(); Supabase creates the session. */
export const POST = (req: Request) => handle(async () => {
  const { code } = await body(req, OtpBody);
  const c = await readChallenge();
  if (!c) { await dropChallenge(); throw new HttpError(410, 'Sesi verifikasi berakhir. Silakan login ulang.', { expired: true }); }

  const ip = await hit('otp-ip:' + clientIp(req), 15, 600);
  if (!ip.ok) throw new HttpError(429, 'Terlalu banyak percobaan dari jaringan Anda. Coba lagi dalam ' + ip.retryAfter + ' detik.');

  const attempt = await takeAttempt(c.id_hash);
  if (attempt === null) { await dropChallenge(c.id_hash); throw new HttpError(429, 'Terkunci setelah ' + MAX_ATTEMPTS + '× gagal verifikasi. Silakan login ulang.', { locked: true }); }

  const token = code.replace(/\D/g, '');
  const sb = await supabaseServer();
  const { data, error } = token.length === 6
    ? await sb.auth.verifyOtp({ phone: '+' + c.phone, token, type: 'sms' })
    : { data: null, error: new Error('format') };

  if (error || !data?.user || !data.session) {
    if (attempt >= MAX_ATTEMPTS) { await dropChallenge(c.id_hash); throw new HttpError(429, 'Terkunci setelah ' + MAX_ATTEMPTS + '× gagal verifikasi. Silakan login ulang.', { locked: true }); }
    throw new HttpError(401, 'Kode OTP salah atau kedaluwarsa. Percobaan ' + attempt + ' dari ' + MAX_ATTEMPTS + '.');
  }
  // Defence in depth: the session must belong to the identity bound to this challenge.
  if (data.user.id !== c.auth_user_id) {
    await sb.auth.signOut({ scope: 'local' });
    await dropChallenge(c.id_hash);
    throw new HttpError(403, 'Verifikasi tidak cocok dengan akun. Silakan login ulang.', { expired: true });
  }
  await dropChallenge(c.id_hash);
  const u = (await query('SELECT nama FROM users WHERE id=$1 AND auth_user_id=$2', [c.user_id, c.auth_user_id]))[0];
  if (!u) { await sb.auth.signOut({ scope: 'local' }); throw new HttpError(404, 'Akun tidak ditemukan.'); }
  return { ok: true, nama: u.nama };
});
