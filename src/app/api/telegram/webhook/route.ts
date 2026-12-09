import { query } from '../../../../server/db';
import { normPhone, otpFor, readStartToken, safeEq, telegramStatus, tg } from '../../../../server/telegram';

export const dynamic = 'force-dynamic';

const SESI_RE = /#sesi:([A-Za-z0-9_-]{10,64})/;
const ok = () => Response.json({ ok: true }); // selalu 200 agar Telegram tidak mengirim ulang

/**
 * Webhook bot Telegram. Didaftarkan dengan `npm run tg:setup` (lihat SECURITY.md).
 * Hanya menerima request yang membawa header rahasia X-Telegram-Bot-Api-Secret-Token.
 */
export async function POST(req: Request) {
  if (telegramStatus() !== 'ok') return Response.json({ error: 'Telegram tidak aktif.' }, { status: 503 });
  if (!safeEq(req.headers.get('x-telegram-bot-api-secret-token') || '', process.env.TELEGRAM_WEBHOOK_SECRET!))
    return Response.json({ error: 'Unauthorized' }, { status: 401 });

  let upd: any;
  try { upd = await req.json(); } catch { return ok(); }
  const m = upd?.message;
  if (!m || m.chat?.type !== 'private') return ok();
  const chat_id = m.chat.id;
  const say = (text: string, extra: Record<string, any> = {}) => tg('sendMessage', { chat_id, text, parse_mode: 'HTML', ...extra });
  const removeKb = { reply_markup: { remove_keyboard: true } };

  try {
    // Langkah 1: /start <token>
    if (typeof m.text === 'string' && m.text.startsWith('/start')) {
      const token = m.text.split(/\s+/)[1] || '';
      const t = readStartToken(token);
      if (!t) {
        await say('Link verifikasi tidak valid atau sudah kedaluwarsa.\nSilakan login ulang di aplikasi DOTS lalu tekan tombol <b>Buka Telegram</b> lagi.', removeKb);
        return ok();
      }
      const sent = await say(
        '<b>Verifikasi login DOTS</b>\n\nTekan tombol <b>📱 Bagikan Nomor Telepon</b> di bawah. ' +
        'Nomor Telegram Anda harus sama dengan nomor HP yang terdaftar di DOTS.\n\n' +
        'Jika Anda tidak sedang login, abaikan pesan ini.\n\n<code>#sesi:' + token + '</code>',
        { reply_markup: { keyboard: [[{ text: '📱 Bagikan Nomor Telepon', request_contact: true }]], one_time_keyboard: true, resize_keyboard: true } });
      if (sent?.result?.message_id)
        await tg('pinChatMessage', { chat_id, message_id: sent.result.message_id, disable_notification: true });
      return ok();
    }

    // Langkah 2: kontak dibagikan
    if (m.contact) {
      if (!m.from || m.contact.user_id !== m.from.id) {
        await say('Bagikan nomor Anda sendiri dengan tombol <b>📱 Bagikan Nomor Telepon</b>, bukan kontak orang lain.');
        return ok();
      }
      const chat = await tg('getChat', { chat_id });
      const pin = chat?.result?.pinned_message;
      const fromBot = pin?.from?.is_bot && String(pin.from.username || '').toLowerCase() === String(process.env.TELEGRAM_BOT_USERNAME).toLowerCase();
      const tok = fromBot ? SESI_RE.exec(pin.text || '')?.[1] : undefined;
      const t = tok ? readStartToken(tok) : null;
      await tg('unpinAllChatMessages', { chat_id });
      if (!t) {
        await say('Sesi verifikasi tidak ditemukan atau sudah kedaluwarsa. Silakan login ulang di DOTS.', removeKb);
        return ok();
      }
      const u = (await query('SELECT hp FROM users WHERE id=$1', [t.uid]))[0];
      const reg = normPhone(u?.hp || '');
      if (!u || reg.length < 10 || String(u.hp).includes('•')) {
        await say('Nomor HP akun Anda belum terdaftar lengkap di DOTS. Hubungi Admin/IT Support.', removeKb);
        return ok();
      }
      if (normPhone(m.contact.phone_number) !== reg) {
        await say('Nomor Telegram Anda <b>tidak cocok</b> dengan nomor HP akun DOTS ini. Kode OTP tidak dikirim.', removeKb);
        return ok();
      }
      await say('Kode OTP DOTS Anda:\n\n<b><code>' + otpFor(t.uid, t.nonce) + '</code></b>\n\nBerlaku 5 menit. <b>Jangan bagikan kode ini kepada siapa pun</b>, termasuk yang mengaku petugas.', removeKb);
      return ok();
    }

    await say('Bot ini hanya untuk mengirim kode OTP login DOTS. Mulai dari halaman login DOTS.');
  } catch (e) {
    console.error('[telegram webhook]', (e as Error).message);
  }
  return ok();
}
