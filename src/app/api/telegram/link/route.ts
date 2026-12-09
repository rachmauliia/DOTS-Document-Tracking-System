import { handle } from '../../../../server/api';
import { HttpError, requireUser } from '../../../../server/auth';
import { createLinkCode, formatCode, linkOf, unlink } from '../../../../server/linking';
import { botUsername } from '../../../../server/telegram';
import { hit } from '../../../../server/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET: link status of the logged-in user (no ids are exposed, only username + date). */
export const GET = () => handle(async () => {
  const me = await requireUser();
  const l = await linkOf(me.id);
  return { linked: !!l, username: l?.tg_username ?? null, linkedAt: l?.linked_at ?? null, bot: botUsername() };
});

/** POST: new one-time linking code (requires a full Supabase session, i.e. password + OTP). */
export const POST = () => handle(async () => {
  const me = await requireUser();
  const lim = await hit('linkcode:' + me.id, 5, 3600);
  if (!lim.ok) throw new HttpError(429, 'Terlalu sering membuat kode penautan. Coba lagi dalam ' + Math.ceil(lim.retryAfter / 60) + ' menit.');
  const { code, expiresIn } = await createLinkCode(me.id);
  return { code: formatCode(code), bot: botUsername(), deepLink: `https://t.me/${botUsername()}?start=link-${code}`, expiresIn };
});

/** DELETE: unlink. Next login will require linking again (after password). */
export const DELETE = () => handle(async () => {
  const me = await requireUser();
  return { ok: true, removed: await unlink(me.id) };
});
