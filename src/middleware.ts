import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

const ADMIN_ONLY = ['/registration', '/report', '/master'];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  let role: string | null = null;
  const tok = req.cookies.get('dots_session')?.value;
  if (tok) {
    try {
      const key = new TextEncoder().encode(process.env.AUTH_SECRET || 'dev-only-secret-change-me-please-32chars');
      role = ((await jwtVerify(tok, key)).payload as any).role ?? null;
    } catch { role = null; }
  }
  if (pathname === '/login') return role ? NextResponse.redirect(new URL('/dashboard', req.url)) : NextResponse.next();
  if (!role) return NextResponse.redirect(new URL('/login', req.url));
  if (pathname === '/') return NextResponse.redirect(new URL('/dashboard', req.url));
  if (role !== 'admin' && ADMIN_ONLY.some(p => pathname === p || pathname.startsWith(p + '/')))
    return NextResponse.redirect(new URL('/dashboard', req.url));
  return NextResponse.next();
}

export const config = { matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'] };
