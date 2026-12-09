import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { PRE_COOKIE, SESSION_COOKIE } from '../../../../server/auth';

/** Dipakai bila cookie sesi masih ada tetapi akunnya sudah tidak ada di database. */
export async function GET(req: Request) {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(PRE_COOKIE);
  return NextResponse.redirect(new URL('/login', req.url));
}
