import { cookies } from 'next/headers';
import { handle, body } from '../../../../server/api';
import { query } from '../../../../server/db';
import { PRE_COOKIE, SESSION_COOKIE, cookieOpts, readToken, signToken } from '../../../../server/auth';
import { checkCode } from '../../../../server/verification';
import { clientIp, hit, reset } from '../../../../server/rateLimit';

const MAX_TRIES = 3;

export const POST = (req: Request) => handle(async () => {
  const { code } = await body<{ code: string }>(req);
  const jar = await cookies();
  const pre = await readToken(jar.get(PRE_COOKIE)?.value, 'otp');
  const gone = (error: string) => { jar.delete(PRE_COOKIE); return Response.json({ error, expired: true }, { status: 410 }); };
  if (!pre?.uid || pre.ch !== 'internal' || !pre.n || !pre.t0) return gone('Sesi verifikasi berakhir. Silakan login ulang.');

  // Pembatas di server (per akun & per IP), selain hitungan percobaan di token.
  const lim = hit('otp:' + pre.uid, 5, 10 * 60_000);
  const limIp = hit('otp-ip:' + clientIp(req), 15, 10 * 60_000);
  if (!lim.ok || !limIp.ok) { jar.delete(PRE_COOKIE); return Response.json({ error: 'Terlalu banyak percobaan verifikasi. Silakan login ulang nanti.', locked: true }, { status: 429 }); }

  const r = checkCode({ uid: pre.uid, n: pre.n, t0: pre.t0, exp: pre.exp }, String(code || '').slice(0, 12));
  if (r === 'challenge_expired') return gone('Sesi verifikasi berakhir. Silakan login ulang.');
  if (r === 'expired_code') {
    // Nomor lama ditolak. Tidak dihitung sebagai salah ketik: pengguna cukup memakai nomor terbaru.
    return Response.json({ error: 'Nomor verifikasi sudah kedaluwarsa. Gunakan nomor terbaru pada pop-up.', stale: true }, { status: 401 });
  }
  if (r === 'wrong') {
    const a = (Number(pre.a) || 0) + 1;
    if (a >= MAX_TRIES) {
      jar.delete(PRE_COOKIE);
      return Response.json({ error: 'Terkunci setelah 3× gagal verifikasi. Silakan login ulang.', locked: true }, { status: 429 });
    }
    // simpan jumlah percobaan di token baru; kedaluwarsa tetap sama (tidak diperpanjang)
    jar.set(PRE_COOKIE, await signToken('otp', { uid: pre.uid, n: pre.n, t0: pre.t0, ch: pre.ch, a }, pre.exp), cookieOpts(Math.max(1, pre.exp - Math.floor(Date.now() / 1000))));
    return Response.json({ error: 'Nomor verifikasi salah. Percobaan ' + a + ' dari ' + MAX_TRIES + '.' }, { status: 401 });
  }

  const u = (await query('SELECT id, role, nama FROM users WHERE id=$1', [pre.uid]))[0];
  if (!u) return Response.json({ error: 'Akun tidak ditemukan.' }, { status: 404 });
  reset('otp:' + pre.uid);
  jar.set(SESSION_COOKIE, await signToken('session', { uid: u.id, role: u.role }, '8h'), cookieOpts(8 * 3600));
  jar.delete(PRE_COOKIE); // challenge sekali pakai
  return { ok: true, nama: u.nama };
});
