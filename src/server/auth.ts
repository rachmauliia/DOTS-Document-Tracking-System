import 'server-only';
import { cache } from 'react';
import { query } from './db';
import { supabaseServer } from './supabase';
import type { Me } from '../lib/types';

/**
 * Session = a genuine Supabase Auth session (cookies managed by @supabase/ssr), created only by
 * supabase.auth.verifyOtp() after the password step. No custom JWTs are issued by DOTS.
 *
 * The DOTS account is resolved from auth.users.id -> public.users.auth_user_id and re-read from the
 * database on every request, so role changes / deleted accounts take effect immediately.
 */
export const PRE_COOKIE = 'dots_pre'; // opaque login-challenge id (NOT a session)

/** Maximum session age regardless of refresh-token rotation (old behaviour: 8h). */
const MAX_SESSION_SEC = 8 * 3600;

const secure = () => (process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production');
export const cookieOpts = (maxAge: number) => ({ httpOnly: true, sameSite: 'lax' as const, secure: secure(), path: '/', maxAge });

export function rowToMe(u: any): Me {
  return { id: u.id, user: u.username, nama: u.nama, role: u.role, status: u.status, dept: u.dept, hp: maskHp(u.hp), kurirId: u.kurir_id };
}

/** Masked phone, e.g. +62 812-••••-4471 (the full number is never sent to the browser). */
export function maskHp(hp: string): string {
  const s = String(hp || '');
  if (!s || s.includes('•')) return s;
  const d = s.replace(/\D/g, '');
  if (d.length < 8) return '••••';
  return s.trim().slice(0, 4) + ' ' + d.slice(d.length - 10, d.length - 7) + '-••••-' + d.slice(-4);
}

/** Current DOTS user (validated against the Supabase Auth server + database), or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<Me | null> => {
  let sb;
  try { sb = await supabaseServer(); } catch (e) { console.error('[auth]', (e as Error).message); return null; }
  const { data, error } = await sb.auth.getUser(); // authoritative: verified by Supabase Auth, not just decoded
  if (error || !data.user) return null;
  const last = data.user.last_sign_in_at ? Date.parse(data.user.last_sign_in_at) : 0;
  if (!last || Date.now() - last > MAX_SESSION_SEC * 1000) return null; // time-boxed session
  const rows = await query('SELECT * FROM users WHERE auth_user_id=$1', [data.user.id]);
  return rows[0] ? rowToMe(rows[0]) : null;
});

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) { super(message); }
}

export async function requireUser(roles?: string[]): Promise<Me> {
  const me = await getSessionUser();
  if (!me) throw new HttpError(401, 'Sesi berakhir. Silakan login kembali.');
  if (roles && !roles.includes(me.role)) throw new HttpError(403, 'Aksi ini tidak diizinkan untuk akun Anda.');
  return me;
}
