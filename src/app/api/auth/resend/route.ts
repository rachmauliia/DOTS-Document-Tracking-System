import { cookies } from 'next/headers';
import { handle } from '../../../../server/api';
import { PRE_COOKIE, readToken } from '../../../../server/auth';
import { startOtp } from '../../../../server/otp';
import { clientIp, hit } from '../../../../server/rateLimit';

/** Memulai ulang challenge (nonce baru): semua nomor sebelumnya langsung tidak berlaku. */
export const POST = (req: Request) => handle(async () => {
  const jar = await cookies();
  const pre = await readToken(jar.get(PRE_COOKIE)?.value, 'otp');
  // Setelah kedaluwarsa, challenge lama tidak bisa diperpanjang: pengguna harus login ulang.
  if (!pre?.uid) return Response.json({ error: 'Sesi verifikasi berakhir. Silakan login ulang.', restart: true }, { status: 410 });
  const r = hit('resend:' + pre.uid + ':' + clientIp(req), 3, 10 * 60_000);
  if (!r.ok) return Response.json({ error: 'Terlalu sering meminta sesi baru. Coba lagi dalam ' + r.retryAfter + ' detik.' }, { status: 429 });
  const o = await startOtp(pre.uid);
  return { ok: true, channel: o.channel, challengeExpiresAt: o.challengeExpiresAt };
});
