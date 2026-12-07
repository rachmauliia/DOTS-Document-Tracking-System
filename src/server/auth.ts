import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { query } from './db';
import type { Me } from '../lib/types';

export const SESSION_COOKIE = 'dots_session';
export const PRE_COOKIE = 'dots_pre';

const key = () => new TextEncoder().encode(process.env.AUTH_SECRET || 'dev-only-secret-change-me-please-32chars');
const secure = () => process.env.COOKIE_SECURE === 'true';

export const signToken = (payload: Record<string, any>, exp: string) =>
  new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(exp).sign(key());
export async function readToken(t?: string | null): Promise<Record<string, any> | null> {
  if (!t) return null;
  try { return (await jwtVerify(t, key())).payload as any; } catch { return null; }
}

export const cookieOpts = (maxAge: number) => ({ httpOnly: true, sameSite: 'lax' as const, secure: secure(), path: '/', maxAge });

export function rowToMe(u: any): Me {
  return { id: u.id, user: u.username, nama: u.nama, role: u.role, status: u.status, dept: u.dept, hp: u.hp, kurirId: u.kurir_id };
}

/** Pengguna yang sedang login (divalidasi ulang ke database), atau null. */
export async function getSessionUser(): Promise<Me | null> {
  const jar = await cookies();
  const p = await readToken(jar.get(SESSION_COOKIE)?.value);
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
