import { cookies } from 'next/headers';
import { handle } from '../../../../server/api';
import { PRE_COOKIE, readToken } from '../../../../server/auth';
import { CODE_PERIOD_SEC, currentCode } from '../../../../server/verification';
import { hit } from '../../../../server/rateLimit';

export const dynamic = 'force-dynamic';

/**
 * Nomor verifikasi aktif untuk challenge di cookie dots_pre.
 * Nomor dihitung di server; browser hanya menampilkannya di pop-up bar dan memanggil ulang
 * endpoint ini saat jendela 60 detik berakhir.
 */
export const GET = () => handle(async () => {
  const jar = await cookies();
  const pre = await readToken(jar.get(PRE_COOKIE)?.value, 'otp');
  if (!pre?.uid || pre.ch !== 'internal' || !pre.n || !pre.t0)
    return Response.json({ error: 'Sesi verifikasi berakhir. Silakan login ulang.', expired: true }, { status: 410 });
  const lim = hit('code:' + pre.uid + ':' + pre.n, 40, 5 * 60_000);
  if (!lim.ok) return Response.json({ error: 'Terlalu banyak permintaan. Coba lagi dalam ' + lim.retryAfter + ' detik.' }, { status: 429 });
  const c = currentCode({ uid: pre.uid, n: pre.n, t0: pre.t0, exp: pre.exp });
  if (!c) {
    jar.delete(PRE_COOKIE);
    return Response.json({ error: 'Sesi verifikasi berakhir. Silakan login ulang.', expired: true }, { status: 410 });
  }
  return { ...c, period: CODE_PERIOD_SEC };
});
