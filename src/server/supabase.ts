import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

/**
 * Supabase clients. ALL Supabase Auth calls in DOTS happen on the server:
 * the browser never talks to Supabase directly (keeps CSP connect-src 'self' and keeps
 * the phone number + OTP flow bound to the password step).
 */
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error('NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY belum diatur.');
  if (process.env.NODE_ENV === 'production' && !url.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url))
    throw new Error('NEXT_PUBLIC_SUPABASE_URL harus HTTPS di produksi.');
  return { url, anon };
}

/**
 * Supabase auth cookies are HttpOnly: DOTS never uses a browser Supabase client, so JavaScript
 * (including any injected script) cannot read the access/refresh tokens.
 */
export const authCookieOptions = () => ({
  httpOnly: true, sameSite: 'lax' as const, path: '/',
  secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production',
});

/** Cookie-bound client for Route Handlers / Server Components (reads & writes the session cookies). */
export async function supabaseServer(): Promise<SupabaseClient> {
  const { url, anon } = supabaseEnv();
  const jar = await cookies();
  return createServerClient(url, anon, {
    cookieOptions: authCookieOptions(),
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => jar.set(name, value, options)); }
        catch { /* called from a Server Component: middleware refreshes the session instead */ }
      },
    },
  });
}

/** Stateless anon client (no session persistence) – used to trigger signInWithOtp. */
export function supabaseAnon(): SupabaseClient {
  const { url, anon } = supabaseEnv();
  return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

/** Service-role client. SERVER ONLY. Used exclusively for Auth admin (user provisioning). */
export function supabaseAdmin(): SupabaseClient {
  const { url } = supabaseEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY belum diatur.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

/** True if the request carries Supabase auth cookies (sb-<ref>-auth-token[.N]). */
export const hasAuthCookie = (names: string[]) => names.some(n => /^sb-.+-auth-token(\.\d+)?$/.test(n));
