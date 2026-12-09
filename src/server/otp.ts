import { cookies } from 'next/headers';
import { PRE_COOKIE, cookieOpts, signToken } from './auth';
import { OTP_TTL_SEC, makeStartToken, newNonce, startLink, telegramStatus } from './telegram';

export type Channel = 'telegram' | 'demo';

/** Saluran OTP yang aktif. Bila bot Telegram terkonfigurasi, OTP demo otomatis dimatikan. */
export function otpChannel(): Channel {
  const s = telegramStatus();
  if (s === 'ok') return 'telegram';
  if (s === 'misconfigured') throw new Error('Konfigurasi Telegram tidak lengkap/tidak valid (TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME, TELEGRAM_WEBHOOK_SECRET).');
  return 'demo';
}

/** Membuat sesi verifikasi OTP baru (cookie dots_pre) dan, untuk Telegram, link bot. */
export async function startOtp(uid: string) {
  const ch = otpChannel();
  const exp = Math.floor(Date.now() / 1000) + OTP_TTL_SEC;
  const n = newNonce();
  const pre = await signToken('otp', { uid, n, ch, a: 0 }, exp);
  (await cookies()).set(PRE_COOKIE, pre, cookieOpts(OTP_TTL_SEC));
  return { channel: ch, tgLink: ch === 'telegram' ? startLink(makeStartToken(uid, n, exp)) : undefined };
}
