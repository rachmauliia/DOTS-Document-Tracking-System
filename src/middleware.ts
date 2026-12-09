import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { ADMIN_ONLY_PREFIX } from './lib/shared';

/**
 * Next.js 15 middleware (Edge runtime). Responsibilities:
 *  1. Per-request CSP nonce for every HTML page (Next.js reads it from the request CSP header).
 *  2. Refresh the Supabase Auth session cookies for page requests.
 *  3. UX gate: no session -> /login; non-admin -> no admin pages. (Real authorization is enforced
 *     again on the server in every page/route via getSessionUser()/requireUser().)
 *  4. CSRF hardening for state-changing API requests.
 * Static security headers live in next.config.mjs (no header is set in both places).
 */
const isDev = process.env.NODE_ENV !== 'production';

function buildCsp(nonce: string) {
  return [
    `default-src 'self'`,
    // Nonce + strict-dynamic: only Next.js' nonced scripts (and what they load) run. No unsafe-inline/unsafe-eval in prod.
    // 'wasm-unsafe-eval' = WebAssembly compilation for the MediaPipe face detector only (NOT JS eval).
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ''}`,
    // <style> elements must carry the nonce; React style={{}} attributes need style-src-attr.
    `style-src 'self' 'nonce-${nonce}'`,
    `style-src-attr 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    `media-src 'self' blob:`,
    `font-src 'self' data:`,
    // The browser never calls Supabase or Telegram directly: all of that is server-side.
    `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
    `worker-src 'self' blob:`,
    `manifest-src 'self'`,
    `frame-src 'none'`,
    `frame-ancestors 'none'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    ...(process.env.VERCEL ? ['upgrade-insecure-requests'] : []), // only where HTTPS is guaranteed
  ].join('; ');
}

/** Reject state-changing requests coming from another site. */
function crossSite(req: NextRequest) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return false;
  if (req.headers.get('sec-fetch-site') === 'cross-site') return true;
  const origin = req.headers.get('origin');
  if (!origin) return false; // server-to-server (Telegram webhook) sends no Origin; it is authenticated by its secret header
  try {
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith('/api/')) {
    if (crossSite(req)) return NextResponse.json({ error: 'Permintaan lintas situs ditolak.' }, { status: 403 });
    return NextResponse.next();
  }

  // ── Supabase session refresh (collect cookie writes, apply to the final response) ──
  const pending: { name: string; value: string; options: any }[] = [];
  let role: string | null = null, authed = false;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && anon) {
    const sb = createServerClient(url, anon, {
      // keep in sync with authCookieOptions() in src/server/supabase.ts
      cookieOptions: { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : !isDev },
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => list.forEach(c => { req.cookies.set(c.name, c.value); pending.push(c); }),
      },
    });
    try {
      const { data } = await sb.auth.getClaims(); // verifies the JWT (and refreshes it when expired)
      const claims: any = data?.claims;
      if (claims?.sub) { authed = true; role = claims.app_metadata?.dots_role ?? null; }
    } catch { /* treat as signed out */ }
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);
  const reqHeaders = new Headers(req.headers); // built AFTER refresh so server components see fresh cookies
  reqHeaders.set('x-nonce', nonce);
  reqHeaders.set('Content-Security-Policy', csp);
  const finish = (res: NextResponse) => {
    res.headers.set('Content-Security-Policy', csp);
    pending.forEach(c => res.cookies.set(c.name, c.value, c.options));
    return res;
  };
  const go = (to: string) => finish(NextResponse.redirect(new URL(to, req.url)));
  const next = () => finish(NextResponse.next({ request: { headers: reqHeaders } }));

  if (pathname === '/login') return next(); // the page itself redirects signed-in users (authoritative check)
  if (!authed) return go('/login');
  if (pathname === '/') return go('/dashboard');
  if (role !== 'admin' && ADMIN_ONLY_PREFIX.some(p => pathname === p || pathname.startsWith(p + '/'))) return go('/dashboard');
  return next();
}

export const config = {
  matcher: [
    // everything except static assets (they still get the static headers from next.config.mjs)
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|mediapipe/|models/).*)',
  ],
};
