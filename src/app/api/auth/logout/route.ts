import { cookies } from 'next/headers';
import { handle } from '../../../../server/api';
import { PRE_COOKIE, SESSION_COOKIE } from '../../../../server/auth';

export const POST = () => handle(async () => {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(PRE_COOKIE);
  return { ok: true };
});
