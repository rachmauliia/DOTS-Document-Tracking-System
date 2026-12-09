import 'server-only';
import { createHash, randomInt } from 'node:crypto';
import { query, tx } from './db';

/**
 * Telegram account linking.
 *  - Code: 10 chars from a 32-symbol alphabet (50 bits), CSPRNG (crypto.randomInt).
 *  - Only SHA-256(code) is stored; TTL 5 minutes; single use; older codes are invalidated.
 *  - The Telegram side must also prove it owns the registered phone number
 *    (contact share, see telegramBot.ts) unless TELEGRAM_LINK_REQUIRE_PHONE_MATCH=false.
 */
export const LINK_TTL_SEC = 300;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 symbols (no I, O, 0, 1) -> 50 bits for 10 chars
const CODE_LEN = 10;
export const CODE_RE = /^[A-HJ-NP-Z2-9]{10}$/;

export const hashCode = (c: string) => createHash('sha256').update('dots-link|' + c).digest('hex');
export const normCode = (raw: string) => String(raw || '').toUpperCase().replace(/[\s-]/g, '');
export const requirePhoneMatch = () => process.env.TELEGRAM_LINK_REQUIRE_PHONE_MATCH !== 'false';

export async function audit(event: string, userId: string | null, tgUserId: number | string | null = null) {
  await query('INSERT INTO telegram_link_audit(user_id, tg_user_id, event) VALUES ($1,$2,$3)', [userId, tgUserId, event]).catch(e => console.error('[link audit]', (e as Error).message));
}

/** Create a fresh code for an already-authenticated DOTS user. Invalidates their previous codes. */
export async function createLinkCode(userId: string): Promise<{ code: string; expiresIn: number }> {
  let code = '';
  for (let i = 0; i < CODE_LEN; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  await tx(async c => {
    await c.query('UPDATE telegram_link_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [userId]);
    await c.query(`INSERT INTO telegram_link_codes(user_id, code_hash, expires_at) VALUES ($1,$2, now() + make_interval(secs => $3))`, [userId, hashCode(code), LINK_TTL_SEC]);
  });
  if (Math.random() < 0.05) query(`DELETE FROM telegram_link_codes WHERE expires_at < now() - interval '7 days'`).catch(() => {});
  await audit('code_created', userId);
  return { code, expiresIn: LINK_TTL_SEC };
}

export const formatCode = (c: string) => c.slice(0, 5) + '-' + c.slice(5);

export async function linkOf(userId: string) {
  return (await query<{ tg_user_id: string; chat_id: string; tg_username: string | null; linked_at: Date }>(
    'SELECT tg_user_id, chat_id, tg_username, linked_at FROM telegram_links WHERE user_id=$1', [userId]))[0] || null;
}

export async function linkedUserOfTelegram(tgUserId: number): Promise<string | null> {
  return (await query<{ user_id: string }>('SELECT user_id FROM telegram_links WHERE tg_user_id=$1', [tgUserId]))[0]?.user_id ?? null;
}

/**
 * Atomically claim an unused, unexpired code for this Telegram user.
 * A code already claimed by a DIFFERENT Telegram user cannot be taken over.
 */
export async function claimCode(code: string, tgUserId: number, chatId: number) {
  return (await query<{ id: string; user_id: string }>(
    `UPDATE telegram_link_codes
        SET claimed_tg_user_id=$2, claimed_chat_id=$3, claimed_at=now()
      WHERE code_hash=$1 AND used_at IS NULL AND expires_at > now()
        AND (claimed_tg_user_id IS NULL OR claimed_tg_user_id=$2)
      RETURNING id, user_id`, [hashCode(code), tgUserId, chatId]))[0] || null;
}

/** The pending (claimed, unused, unexpired) code of this Telegram user, if any. */
export async function pendingClaim(tgUserId: number) {
  return (await query<{ id: string; user_id: string; hp: string }>(
    `SELECT c.id, c.user_id, u.hp FROM telegram_link_codes c JOIN users u ON u.id=c.user_id
      WHERE c.claimed_tg_user_id=$1 AND c.used_at IS NULL AND c.expires_at > now()
      ORDER BY c.claimed_at DESC LIMIT 1`, [tgUserId]))[0] || null;
}

export const burnCode = (id: string) => query('UPDATE telegram_link_codes SET used_at=now() WHERE id=$1 AND used_at IS NULL', [id]);

export type FinalizeResult = 'linked' | 'replayed' | 'telegram_taken';

/** Consume the code and create/replace the user's link in ONE transaction. */
export async function finalizeLink(codeId: string, userId: string, tgUserId: number, chatId: number, username: string | null): Promise<FinalizeResult> {
  const res = await tx<FinalizeResult>(async c => {
    const used = await c.query('UPDATE telegram_link_codes SET used_at=now() WHERE id=$1 AND used_at IS NULL RETURNING id', [codeId]);
    if (!used.rowCount) return 'replayed';
    await c.query('UPDATE telegram_link_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [userId]);
    const other = await c.query('SELECT user_id FROM telegram_links WHERE (tg_user_id=$1 OR chat_id=$2) AND user_id<>$3', [tgUserId, chatId, userId]);
    if (other.rowCount) return 'telegram_taken';
    await c.query(
      `INSERT INTO telegram_links(user_id, tg_user_id, chat_id, tg_username) VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id) DO UPDATE SET tg_user_id=EXCLUDED.tg_user_id, chat_id=EXCLUDED.chat_id,
                                           tg_username=EXCLUDED.tg_username, linked_at=now()`,
      [userId, tgUserId, chatId, username ? username.slice(0, 64) : null]);
    return 'linked';
  }).catch(e => {
    if ((e as any)?.code === '23505') return 'telegram_taken' as const; // unique race
    throw e;
  });
  await audit(res === 'linked' ? 'linked' : res === 'telegram_taken' ? 'already_linked' : 'invalid_code', userId, tgUserId);
  return res;
}

export async function unlink(userId: string) {
  const r = await query('DELETE FROM telegram_links WHERE user_id=$1 RETURNING tg_user_id', [userId]);
  if (r.length) await audit('unlinked', userId, r[0].tg_user_id);
  return r.length > 0;
}
