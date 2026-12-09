import { cookies } from 'next/headers';
import { handle, body } from '../../../../server/api';
import { query } from '../../../../server/db';
import { PRE_COOKIE, SESSION_COOKIE, cookieOpts, readToken, signToken } from '../../../../server/auth';
import { otpFor, safeEq } from '../../../../server/telegram';
import { clientIp, hit, reset } from '../../../../server/rateLimit';

const MAX_TRIES = 3;

export const POST = (req: Request) => handle(async () => {
  const { code } = await body<{ code: string }>(req);
  const jar = await cookies();
  const pre = await readToken(jar.get(PRE_COOKIE)?.value, 'otp');
  if (!pre?.uid) return Response.json({ error: 'Kode OTP sudah kedaluwarsa. Silakan login ulang.', expired: true }, { status: 410 });

  // Pembatas di server (dulu hanya di browser, sehingga OTP bisa ditebak tanpa batas lewat API).
  const lim = hit('otp:' + pre.uid, 5, 10 * 60_000);
  const limIp = hit('otp-ip:' + clientIp(req), 15, 10 * 60_000);
  if (!lim.ok || !limIp.ok) { jar.delete(PRE_COOKIE); return Response.json({ error: 'Terlalu banyak percobaan OTP. Silakan login ulang nanti.', locked: true }, { status: 429 }); }

  const v = String(code || '').replace(/\D/g, '').slice(0, 6);
  const expected = pre.ch === 'telegram' ? otpFor(pre.uid, pre.n) : (process.env.OTP_DEMO_CODE || '123456');
  if (pre.ch === 'demo' && process.env.TELEGRAM_BOT_TOKEN) return Response.json({ error: 'Sesi tidak valid. Silakan login ulang.', expired: true }, { status: 410 });

  if (v.length !== 6 || !safeEq(v, expected)) {
    const a = (Number(pre.a) || 0) + 1;
    if (a >= MAX_TRIES) {
      jar.delete(PRE_COOKIE);
      return Response.json({ error: 'Terkunci setelah 3× gagal verifikasi. Silakan login ulang.', locked: true }, { status: 429 });
    }
    // simpan jumlah percobaan di token baru, kedaluwarsa tetap sama (tidak diperpanjang)
    jar.set(PRE_COOKIE, await signToken('otp', { uid: pre.uid, n: pre.n, ch: pre.ch, a }, pre.exp), cookieOpts(Math.max(1, pre.exp - Math.floor(Date.now() / 1000))));
    return Response.json({ error: 'Kode OTP salah. Percobaan ' + a + ' dari ' + MAX_TRIES + '.' }, { status: 401 });
  }

  const u = (await query('SELECT id, role, nama FROM users WHERE id=$1', [pre.uid]))[0];
  if (!u) return Response.json({ error: 'Akun tidak ditemukan.' }, { status: 404 });
  reset('otp:' + pre.uid);
  jar.set(SESSION_COOKIE, await signToken('session', { uid: u.id, role: u.role }, '8h'), cookieOpts(8 * 3600));
  jar.delete(PRE_COOKIE);
  return { ok: true, nama: u.nama };
});
