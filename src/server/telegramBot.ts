import 'server-only';
import { z } from 'zod';
import { botUsername, esc, sendMessage } from './telegram';
import { hit } from './rateLimit';
import { normPhone, usablePhone } from '../lib/phone';
import {
  CODE_RE, audit, burnCode, claimCode, finalizeLink, linkedUserOfTelegram, normCode, pendingClaim, requirePhoneMatch,
} from './linking';

/* ── Update validation (only the fields DOTS uses; everything else is ignored) ── */
const User = z.object({ id: z.number().int().positive(), is_bot: z.boolean(), username: z.string().max(64).optional() });
const Message = z.object({
  message_id: z.number().int(),
  from: User.optional(),
  chat: z.object({ id: z.number().int(), type: z.string().max(20) }),
  text: z.string().max(4096).optional(),
  contact: z.object({ phone_number: z.string().max(32), user_id: z.number().int().optional() }).optional(),
});
export const Update = z.object({ update_id: z.number().int().nonnegative(), message: Message.optional() }).passthrough();
export type TgUpdate = z.infer<typeof Update>;

export const START_TEXT =
  'Welcome to DOTS Verification!\n' +
  'Your Telegram account can be connected to your DOTS account to receive secure login verification codes.\n' +
  'Please log in to the DOTS website and follow the Telegram linking instructions.';

const HELP_TEXT =
  '<b>DOTS Verification Bot</b>\n\n' +
  '/start – informasi bot\n' +
  '/help – bantuan\n' +
  '/link KODE – tautkan Telegram ini ke akun DOTS Anda\n\n' +
  'Kode penautan didapat setelah login di website DOTS (berlaku 5 menit, sekali pakai).\n' +
  'Bot ini <b>tidak pernah</b> meminta password Anda. Jangan bagikan kode OTP kepada siapa pun.';

const UNKNOWN_TEXT = 'Perintah tidak dikenal. Kirim /help untuk melihat perintah yang tersedia.';
const removeKb = { remove_keyboard: true };
const contactKb = { keyboard: [[{ text: '📱 Bagikan Nomor Telepon', request_contact: true }]], one_time_keyboard: true, resize_keyboard: true };

/** Parse "/cmd@Bot arg". Returns null if the command is addressed to another bot. */
export function parseCommand(text: string): { cmd: string; arg: string } | null {
  const m = /^\/([A-Za-z0-9_]{1,32})(?:@([A-Za-z0-9_]{3,64}))?(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (!m) return null;
  if (m[2] && m[2].toLowerCase() !== botUsername().toLowerCase()) return null;
  return { cmd: m[1].toLowerCase(), arg: (m[3] || '').trim().slice(0, 64) };
}

/** Handle one validated update. Throws only on infrastructure errors (DB down) so the route can return 5xx. */
export async function handleUpdate(upd: TgUpdate): Promise<'handled' | 'ignored'> {
  const m = upd.message;
  // Only private chats with a real human sender. Groups/channels/bots are ignored silently.
  if (!m || !m.from || m.from.is_bot || m.chat.type !== 'private' || m.chat.id !== m.from.id) return 'ignored';
  const chatId = m.chat.id, from = m.from;
  const say = (html: string, replyMarkup?: unknown) => sendMessage(chatId, html, { replyMarkup });

  if (m.contact) { await onContact(chatId, from.id, from.username ?? null, m.contact, say); return 'handled'; }
  if (typeof m.text !== 'string') return 'ignored';

  const c = parseCommand(m.text);
  if (!c) { await say(m.text.startsWith('/') ? UNKNOWN_TEXT : 'Kirim /help untuk bantuan.'); return 'handled'; }
  switch (c.cmd) {
    case 'start':
      // Deep link t.me/<bot>?start=link-<CODE> behaves like /link <CODE>.
      if (/^link[-_]/i.test(c.arg)) { await onLink(chatId, from.id, from.username ?? null, c.arg.slice(5), say); return 'handled'; }
      await say(esc(START_TEXT), removeKb);
      return 'handled';
    case 'help':
      await say(HELP_TEXT);
      return 'handled';
    case 'link':
      await onLink(chatId, from.id, from.username ?? null, c.arg, say);
      return 'handled';
    default:
      await say(UNKNOWN_TEXT);
      return 'handled';
  }
}

type Say = (html: string, replyMarkup?: unknown) => Promise<unknown>;

async function onLink(chatId: number, tgUserId: number, username: string | null, rawCode: string, say: Say) {
  const rl = await hit('tg-link:' + tgUserId, 5, 600);
  if (!rl.ok) { await audit('rate_limited', null, tgUserId); await say('Terlalu banyak percobaan. Coba lagi dalam ' + Math.ceil(rl.retryAfter / 60) + ' menit.'); return; }

  const code = normCode(rawCode);
  if (!CODE_RE.test(code)) { await say('Format: <code>/link KODE</code>\nKode 10 karakter didapat setelah login di website DOTS.'); return; }

  const claim = await claimCode(code, tgUserId, chatId);
  if (!claim) { await audit('invalid_code', null, tgUserId); await say('Kode penautan tidak valid, sudah dipakai, atau kedaluwarsa. Buat kode baru di website DOTS.'); return; }

  const existing = await linkedUserOfTelegram(tgUserId);
  if (existing && existing !== claim.user_id) {
    await burnCode(claim.id);
    await audit('already_linked', claim.user_id, tgUserId);
    await say('Akun Telegram ini sudah tertaut ke akun DOTS lain. Putuskan tautan lama dari website DOTS terlebih dahulu.', removeKb);
    return;
  }

  if (requirePhoneMatch()) {
    await audit('claimed', claim.user_id, tgUserId);
    await say('Kode diterima. Untuk keamanan, tekan tombol <b>📱 Bagikan Nomor Telepon</b> di bawah.\n' +
      'Nomor Telegram Anda harus sama dengan nomor HP yang terdaftar di DOTS.', contactKb);
    return;
  }
  await finish(claim.id, claim.user_id, tgUserId, chatId, username, say);
}

async function onContact(chatId: number, tgUserId: number, username: string | null, contact: { phone_number: string; user_id?: number }, say: Say) {
  // Must be the sender's OWN contact (Telegram fills user_id only for the sender's verified number).
  if (contact.user_id !== tgUserId) { await say('Bagikan nomor Anda sendiri dengan tombol <b>📱 Bagikan Nomor Telepon</b>, bukan kontak orang lain.'); return; }
  const p = await pendingClaim(tgUserId);
  if (!p) { await say('Tidak ada permintaan penautan yang aktif. Kirim <code>/link KODE</code> dari website DOTS.', removeKb); return; }
  const reg = usablePhone(p.hp);
  if (!reg || normPhone(contact.phone_number) !== reg) {
    await burnCode(p.id);
    await audit('phone_mismatch', p.user_id, tgUserId);
    await say('Nomor Telegram Anda <b>tidak cocok</b> dengan nomor HP akun DOTS. Penautan dibatalkan. Hubungi Admin bila nomor terdaftar salah.', removeKb);
    return;
  }
  await finish(p.id, p.user_id, tgUserId, chatId, username, say);
}

async function finish(codeId: string, userId: string, tgUserId: number, chatId: number, username: string | null, say: Say) {
  const r = await finalizeLink(codeId, userId, tgUserId, chatId, username);
  if (r === 'linked') await say('✅ Telegram berhasil ditautkan ke akun DOTS Anda. Kode verifikasi login akan dikirim ke chat ini.', removeKb);
  else if (r === 'telegram_taken') await say('Akun Telegram ini sudah tertaut ke akun DOTS lain.', removeKb);
  else await say('Kode penautan sudah dipakai. Buat kode baru di website DOTS.', removeKb);
}
