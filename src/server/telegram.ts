import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * OTP lewat Telegram TANPA mengubah skema database.
 *
 * Kendala: Bot Telegram tidak bisa mengirim pesan ke nomor HP. Bot hanya bisa membalas
 * pengguna yang sudah menekan "Start" di bot, dan nomor HP baru diketahui bila pengguna
 * menekan tombol "Bagikan Nomor Telepon". Karena tidak ada tabel baru, alur dibuat stateless:
 *
 *  1. Password benar -> server membuat token start bertanda tangan (uid + nonce + kedaluwarsa)
 *     dan link t.me/<bot>?start=<token>.
 *  2. Pengguna membuka link -> webhook menerima "/start <token>", memverifikasi tanda tangan,
 *     mengirim pesan berisi token + tombol "Bagikan Nomor Telepon", lalu MEMASANG PIN pesan itu
 *     (pin dipakai sebagai penyimpan state sementara di chat itu sendiri).
 *  3. Pengguna membagikan kontaknya sendiri -> webhook membaca pesan ter-pin (getChat), mencocokkan
 *     nomor kontak dengan users.hp. Bila cocok, bot mengirim OTP 6 digit.
 *  4. OTP = HMAC(AUTH_SECRET, uid|nonce) sehingga server bisa memverifikasinya tanpa menyimpan apa pun.
 */

const API = 'https://api.telegram.org';
const TOKEN_RE = /^\d{5,}:[A-Za-z0-9_-]{30,}$/;
export const OTP_TTL_SEC = 300;

export function telegramStatus(): 'off' | 'ok' | 'misconfigured' {
  const tok = process.env.TELEGRAM_BOT_TOKEN, user = process.env.TELEGRAM_BOT_USERNAME;
  if (!tok && !user) return 'off';
  if (!tok || !TOKEN_RE.test(tok) || !user || !process.env.TELEGRAM_WEBHOOK_SECRET) return 'misconfigured';
  return 'ok';
}

const secret = () => {
  const s = process.env.AUTH_SECRET || '';
  if (s.length < 32 && process.env.NODE_ENV === 'production') throw new Error('AUTH_SECRET belum diatur.');
  return s || 'dev-only-secret-change-me-please-32chars-local-only';
};
const mac = (data: string, len: number) => createHmac('sha256', secret()).update(data).digest('hex').slice(0, len); // hex: tanpa '_'

export const newNonce = () => randomBytes(5).toString('hex'); // 10 karakter hex (tanpa '_')

/** Token start Telegram: <uid>_<exp36>_<nonce>_<sig>, maks 64 karakter [A-Za-z0-9_-]. */
export function makeStartToken(uid: string, nonce: string, expSec: number) {
  const body = `${uid}_${expSec.toString(36)}_${nonce}`;
  const t = `${body}_${mac('tg-start|' + body, 16)}`;
  if (t.length > 64 || !/^[A-Za-z0-9_-]+$/.test(t)) throw new Error('ID pengguna tidak cocok untuk link Telegram.');
  return t;
}

export function readStartToken(t: string): { uid: string; nonce: string; exp: number } | null {
  const parts = String(t || '').split('_');
  if (parts.length < 4) return null;
  const sig = parts.pop()!, nonce = parts.pop()!, exp36 = parts.pop()!, uid = parts.join('_');
  const body = `${uid}_${exp36}_${nonce}`;
  if (!safeEq(sig, mac('tg-start|' + body, 16))) return null;
  const exp = parseInt(exp36, 36);
  if (!exp || exp * 1000 < Date.now()) return null;
  return { uid, nonce, exp };
}

/** OTP 6 digit yang deterministik untuk (uid, nonce). */
export function otpFor(uid: string, nonce: string) {
  const h = createHmac('sha256', secret()).update('tg-otp|' + uid + '|' + nonce).digest();
  return String(h.readUInt32BE(0) % 1_000_000).padStart(6, '0');
}

export function safeEq(a: string, b: string) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export const startLink = (token: string) => `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=${token}`;

/** Normalisasi nomor Indonesia ke format 62xxxxxxxxxx. */
export function normPhone(p: string) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return d;
}

export async function tg(method: string, body: Record<string, any>) {
  const r = await fetch(`${API}/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.error('[telegram]', method, r.status, j.description); // token tidak pernah dicetak
  return j;
}
