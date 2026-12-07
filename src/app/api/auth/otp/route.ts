import { cookies } from 'next/headers';
import { handle, body } from '../../../../server/api';
import { query } from '../../../../server/db';
import { PRE_COOKIE, SESSION_COOKIE, cookieOpts, readToken, signToken } from '../../../../server/auth';

export const POST = (req: Request) => handle(async () => {
  const { code } = await body<{ code: string }>(req);
  const jar = await cookies();
  const pre = await readToken(jar.get(PRE_COOKIE)?.value);
  if (!pre || pre.purpose !== 'otp') return Response.json({ error: 'Kode OTP sudah kedaluwarsa. Kirim ulang kode.', expired: true }, { status: 410 });
  if (String(code) !== (process.env.OTP_DEMO_CODE || '123456')) return Response.json({ error: 'Kode OTP salah.' }, { status: 401 });
  const u = (await query('SELECT id, role, nama FROM users WHERE id=$1', [pre.uid]))[0];
  if (!u) return Response.json({ error: 'Akun tidak ditemukan.' }, { status: 404 });
  jar.set(SESSION_COOKIE, await signToken({ uid: u.id, role: u.role }, '8h'), cookieOpts(8 * 3600));
  jar.delete(PRE_COOKIE);
  return { ok: true, nama: u.nama };
});
