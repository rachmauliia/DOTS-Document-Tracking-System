import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import { authSecret } from './lib/secret';
import { ADMIN_ONLY_PREFIX } from './lib/shared';

const isDev = process.env.NODE_ENV !== 'production';

/** Content-Security-Policy berbasis nonce (dibuat ulang tiap request). */
function buildCsp(nonce: string) {
  return [
    `default-src 'self'`,
    // 'strict-dynamic': hanya skrip ber-nonce (dari Next.js) + skrip yang dimuat olehnya.
    // 'wasm-unsafe-eval': dibutuhkan WebAssembly deteksi wajah (MediaPipe), BUKAN eval() JavaScript.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ''}`,
    // Elemen <style> hanya boleh dari file sendiri / ber-nonce. 'unsafe-inline' DIBATASI ke atribut
    // style="" (style-src-attr) karena React merender style={{...}} sebagai atribut; atribut style
    // tidak bisa menjalankan skrip. Browser lama tanpa dukungan style-src-attr memakai style-src.
    `style-src 'self' 'nonce-${nonce}'${isDev ? " 'unsafe-inline'" : ''}`,
    `style-src-elem 'self' 'nonce-${nonce}'${isDev ? " 'unsafe-inline'" : ''}`,
    `style-src-attr 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    `media-src 'self' blob:`,
    `font-src 'self' data:`,
    `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
    `worker-src 'self' blob:`,
    `manifest-src 'self'`,
    `frame-src 'none'`,
    `frame-ancestors 'none'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    ...(process.env.VERCEL ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

async function roleOf(req: NextRequest): Promise<string | null> {
  const tok = req.cookies.get('dots_session')?.value;
  if (!tok) return null;
  try {
    const { payload } = await jwtVerify(tok, authSecret(), { algorithms: ['HS256'] });
    if ((payload as any).typ !== 'session') return null; // token pra-OTP bukan sesi
    return (payload as any).role ?? null;
  } catch {
    return null;
  }
}

/** Tolak request yang mengubah data jika datang dari situs lain (perlindungan CSRF tambahan). */
function crossSite(req: NextRequest) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return false;
  if (req.headers.get('sec-fetch-site') === 'cross-site') return true;
  const origin = req.headers.get('origin');
  if (!origin) return false; // mis. klien server-ke-server tidak mengirim Origin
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

  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);
  const reqHeaders = new Headers(req.headers);
  reqHeaders.set('x-nonce', nonce);
  reqHeaders.set('Content-Security-Policy', csp); // Next.js membaca nonce dari sini untuk skripnya
  const withCsp = (res: NextResponse) => { res.headers.set('Content-Security-Policy', csp); return res; };
  const go = (to: string) => withCsp(NextResponse.redirect(new URL(to, req.url)));

  const role = await roleOf(req);
  if (pathname === '/login') return role ? go('/dashboard') : withCsp(NextResponse.next({ request: { headers: reqHeaders } }));
  if (!role) return go('/login');
  if (pathname === '/') return go('/dashboard');
  if (role !== 'admin' && ADMIN_ONLY_PREFIX.some(p => pathname === p || pathname.startsWith(p + '/'))) return go('/dashboard');
  return withCsp(NextResponse.next({ request: { headers: reqHeaders } }));
}

export const config = {
  matcher: [
    // semua path kecuali aset statis (header statis tetap dipasang lewat next.config.mjs)
    '/((?!_next/static|_next/image|favicon.ico|mediapipe/|models/).*)',
  ],
};
