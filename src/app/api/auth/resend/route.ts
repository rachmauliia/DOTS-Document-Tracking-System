import { cookies } from 'next/headers';
import { handle } from '../../../../server/api';
import { PRE_COOKIE, cookieOpts, readToken, signToken } from '../../../../server/auth';

export const POST = () => handle(async () => {
  const jar = await cookies();
  const pre = await readToken(jar.get(PRE_COOKIE)?.value);
  // Setelah kedaluwarsa, token lama tidak bisa diperpanjang: pengguna harus login ulang.
  if (!pre?.uid) return Response.json({ error: 'Sesi verifikasi berakhir. Silakan login ulang.', restart: true }, { status: 410 });
  jar.set(PRE_COOKIE, await signToken({ uid: pre.uid, purpose: 'otp' }, '5m'), cookieOpts(300));
  return { ok: true };
});
