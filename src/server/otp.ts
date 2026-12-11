import { cookies } from 'next/headers';
import { PRE_COOKIE, cookieOpts, signToken } from './auth';
import { CHALLENGE_TTL_SEC, newNonce } from './verification';

export type Channel = 'internal';

/**
 * Membuat challenge verifikasi internal baru (cookie HttpOnly dots_pre).
 * Nonce baru setiap kali -> semua nomor dari challenge sebelumnya otomatis tidak berlaku.
 */
export async function startOtp(uid: string) {
  const t0 = Math.floor(Date.now() / 1000);
  const exp = t0 + CHALLENGE_TTL_SEC;
  const pre = await signToken('otp', { uid, n: newNonce(), t0, ch: 'internal', a: 0 }, exp);
  (await cookies()).set(PRE_COOKIE, pre, cookieOpts(CHALLENGE_TTL_SEC));
  return { channel: 'internal' as Channel, challengeExpiresAt: exp * 1000 };
}
