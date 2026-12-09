import { handle } from '../../../../server/api';
import { dropChallenge } from '../../../../server/otp';
import { cookies } from 'next/headers';
import { hasAuthCookie, supabaseServer } from '../../../../server/supabase';

export const runtime = 'nodejs';

/** Revokes this session's refresh token at Supabase and clears the auth cookies. */
export const POST = () => handle(async () => {
  try { await (await supabaseServer()).auth.signOut({ scope: 'local' }); } catch (e) { console.error('[logout]', (e as Error).message); }
  await dropChallenge();
  const jar = await cookies();
  jar.getAll().forEach(c => { if (hasAuthCookie([c.name])) jar.delete(c.name); }); // belt and braces
  return { ok: true };
});
