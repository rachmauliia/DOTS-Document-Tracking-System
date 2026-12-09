import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { query } from './db';
import { authSecret } from '../lib/secret';
import type { Me } from '../lib/types';

export const SESSION_COOKIE = 'dots_session';
export const PRE_COOKIE = 'dots_pre';

/** Jenis token. Token pra-OTP TIDAK boleh bisa dipakai sebagai token sesi (dulu bisa: bypass OTP). */
export type TokenType = 'session' | 'otp';

/** Cookie Secure: aktif otomatis di Vercel; di luar Vercel ikuti COOKIE_SECURE. */
const secure = () => (process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : !!process.env.VERCEL);

export const signToken = (typ: TokenType, payload: Record<string, any>, exp: string | number) =>
  new SignJWT({ ...payload, typ }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(exp).sign(authSecret());

export async function readToken(t: string | null | undefined, typ: TokenType): Promise<Record<string, any> | null> {
  if (!t) return null;
  try {
    const p = (await jwtVerify(t, authSecret(), { algorithms: ['HS256'] })).payload as any;
    return p.typ === typ ? p : null;
  } catch {
    return null;
  }
}

export const cookieOpts = (maxAge: number) => ({
  httpOnly: true, sameSite: 'lax' as const, secure: secure(), path: '/', maxAge,
  ...(secure() ? { priority: 'high' as const } : {}),
});

export function rowToMe(u: any): Me {
  return { id: u.id, user: u.username, nama: u.nama, role: u.role, status: u.status, dept: u.dept, hp: maskHp(u.hp), kurirId: u.kurir_id };
}

/** Tampilkan nomor HP tersamar, mis. +62 812-••••-4471 (nomor lengkap tidak dikirim ke browser). */
export function maskHp(hp: string): string {
  const s = String(hp || '');
  if (!s || s.includes('•')) return s;
  const d = s.replace(/\D/g, '');
  if (d.length < 8) return '••••';
  return s.trim().slice(0, 4) + ' ' + d.slice(d.length - 10, d.length - 7) + '-••••-' + d.slice(-4);
}

/** Pengguna yang sedang login (divalidasi ulang ke database), atau null. */
export async function getSessionUser(): Promise<Me | null> {
  const jar = await cookies();
  const p = await readToken(jar.get(SESSION_COOKIE)?.value, 'session');
  if (!p?.uid) return null;
  const rows = await query('SELECT * FROM users WHERE id=$1', [p.uid]);
  return rows[0] ? rowToMe(rows[0]) : null;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function requireUser(roles?: string[]): Promise<Me> {
  const me = await getSessionUser();
  if (!me) throw new HttpError(401, 'Sesi berakhir. Silakan login kembali.');
  if (roles && !roles.includes(me.role)) throw new HttpError(403, 'Aksi ini tidak diizinkan untuk akun Anda.');
  return me;
}
