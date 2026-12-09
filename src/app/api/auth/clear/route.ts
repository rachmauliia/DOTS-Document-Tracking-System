import { NextResponse } from 'next/server';
import { dropChallenge } from '../../../../server/otp';
import { cookies } from 'next/headers';
import { hasAuthCookie, supabaseServer } from '../../../../server/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Used when Supabase cookies exist but no valid DOTS account/session is behind them. */
export async function GET(req: Request) {
  try { await (await supabaseServer()).auth.signOut({ scope: 'local' }); } catch { /* cookies still cleared below */ }
  await dropChallenge();
  const jar = await cookies();
  jar.getAll().forEach(c => { if (hasAuthCookie([c.name])) jar.delete(c.name); }); // belt and braces
  return NextResponse.redirect(new URL('/login', req.url));
}
