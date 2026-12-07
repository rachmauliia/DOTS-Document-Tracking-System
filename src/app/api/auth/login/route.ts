import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { handle, body } from '../../../../server/api';
import { query } from '../../../../server/db';
import { PRE_COOKIE, cookieOpts, signToken } from '../../../../server/auth';

/* Penguncian sederhana di memori: 3x gagal -> terkunci 30 detik (per username). */
const fails = new Map<string, { n: number; lock: number }>();

export const POST = (req: Request) => handle(async () => {
  const b = await body<{ tipe: string; user: string; pass: string }>(req);
  const user = String(b.user || '').trim().toLowerCase();
  const err = (error: string, status = 400) => Response.json({ error }, { status });
  const f = fails.get(user) || { n: 0, lock: 0 };
  if (Date.now() < f.lock) return err('Akun terkunci sementara. Coba lagi dalam ' + Math.ceil((f.lock - Date.now()) / 1000) + ' detik.', 429);
  if (!user) return err('Username wajib diisi.');
  if (!b.pass) return err('Password wajib diisi.');

  const u = (await query('SELECT * FROM users WHERE username=$1', [user]))[0];
  const ok = u ? await bcrypt.compare(String(b.pass), u.password_hash) : (await bcrypt.compare('x', '$2a$10$7EqJtq98hPqEX7fNZaFWoOa5pU1m0m3Z1f2xqkq3F0w1YgKQ4m3uW'), false);
  if (!ok) {
    f.n++;
    if (f.n >= 3) { fails.set(user, { n: 0, lock: Date.now() + 3e4 }); return err('Akun terkunci setelah 3× gagal login. Hubungi IT Support ext. 1234 (simulasi: tunggu 30 detik).', 429); }
    fails.set(user, f);
    return err('Username atau password salah. Percobaan ' + f.n + ' dari 3.', 401);
  }
  if (u.status !== b.tipe) return err('Akun ini terdaftar sebagai ' + u.status + '. Pilih tipe akun yang sesuai.');
  fails.delete(user);

  const pre = await signToken({ uid: u.id, purpose: 'otp' }, '5m');
  (await cookies()).set(PRE_COOKIE, pre, cookieOpts(300));
  return { ok: true, hp: u.hp };
});
