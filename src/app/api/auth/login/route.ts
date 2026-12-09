import bcrypt from 'bcryptjs';
import { handle, body } from '../../../../server/api';
import { LoginBody } from '../../../../server/schemas';
import { query } from '../../../../server/db';
import { HttpError, maskHp } from '../../../../server/auth';
import { createChallenge, ensureAuthUser, sendSupabaseOtp, RESEND_COOLDOWN_SEC } from '../../../../server/otp';
import { createLinkCode, formatCode, linkOf } from '../../../../server/linking';
import { botUsername } from '../../../../server/telegram';
import { usablePhone } from '../../../../lib/phone';
import { clientIp, hit, reset } from '../../../../server/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// bcrypt hash of a random string: keeps response time equal for unknown usernames (anti-enumeration).
const DUMMY_HASH = '$2b$10$nnqw8H/uFcS24RUVqYRvAOCoi4Rb7TxPBqWG6aa9qYJto/46l5qUK';

/**
 * Step 1: username + password (existing DOTS credential, bcrypt).
 *  - Telegram not linked yet -> returns a one-time linking code (5 min) for @DOTS_Verification_Bot.
 *  - Telegram linked         -> Supabase signInWithOtp() -> Send SMS Hook -> Telegram; sets login challenge.
 */
export const POST = (req: Request) => handle(async () => {
  const b = await body(req, LoginBody);
  const user = b.user.trim().toLowerCase();

  const ip = await hit('login-ip:' + clientIp(req), 20, 600);
  if (!ip.ok) throw new HttpError(429, 'Terlalu banyak percobaan dari jaringan Anda. Coba lagi dalam ' + ip.retryAfter + ' detik.');
  const lockKey = 'login-fail:' + user;

  const u = (await query('SELECT id, role, status, hp, password_hash, auth_user_id FROM users WHERE username=$1', [user]))[0];
  const ok = (await bcrypt.compare(b.pass, u ? u.password_hash : DUMMY_HASH)) && !!u;
  if (!ok) {
    const f = await hit(lockKey, 3, 300);
    if (!f.ok) throw new HttpError(429, 'Akun terkunci sementara setelah 3× gagal login. Coba lagi dalam ' + f.retryAfter + ' detik atau hubungi IT Support ext. 1234.');
    throw new HttpError(401, 'Username atau password salah.');
  }
  // Lock also applies to correct passwords while active (otherwise the lock is meaningless).
  const lock = await hit(lockKey, 3, 300).then(r => r.count > 3 ? r : null);
  if (lock) throw new HttpError(429, 'Akun terkunci sementara setelah 3× gagal login. Coba lagi dalam ' + lock.retryAfter + ' detik.');
  if (u.status !== b.tipe) throw new HttpError(400, 'Akun ini terdaftar sebagai ' + u.status + '. Pilih tipe akun yang sesuai.');
  await reset(lockKey);

  const phone = usablePhone(u.hp);
  if (!phone) throw new HttpError(409, 'Nomor HP akun Anda belum terdaftar lengkap di DOTS. Hubungi Admin/IT Support.');

  const link = await linkOf(u.id);
  if (!link) {
    const lim = await hit('linkcode:' + u.id, 5, 3600);
    if (!lim.ok) throw new HttpError(429, 'Terlalu sering membuat kode penautan. Coba lagi dalam ' + Math.ceil(lim.retryAfter / 60) + ' menit.');
    const { code, expiresIn } = await createLinkCode(u.id);
    return { ok: true, needLink: true, code: formatCode(code), bot: botUsername(), deepLink: `https://t.me/${botUsername()}?start=link-${code}`, expiresIn };
  }

  const sendLim = await hit('otp-send:' + u.id, 5, 3600);
  if (!sendLim.ok) throw new HttpError(429, 'Terlalu sering meminta kode. Coba lagi dalam ' + Math.ceil(sendLim.retryAfter / 60) + ' menit.');
  const authUserId = await ensureAuthUser(u, phone);
  await sendSupabaseOtp(phone);
  await createChallenge(u.id, authUserId, phone);
  return { ok: true, channel: 'telegram', hp: maskHp(u.hp), cooldown: RESEND_COOLDOWN_SEC };
});
