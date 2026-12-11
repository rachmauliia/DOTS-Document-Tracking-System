import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { authSecret } from '../lib/secret';

/**
 * Nomor verifikasi INTERNAL (pengganti OTP Telegram). Tidak ada layanan pesan eksternal.
 *
 * Cara kerja (stateless, tanpa tabel baru):
 *  1. Password benar -> server membuat "challenge": uid + nonce acak 128-bit + waktu mulai t0.
 *     Challenge disimpan di cookie HttpOnly bertanda tangan (dots_pre), BUKAN di JavaScript.
 *  2. Nomor 6 digit untuk jendela ke-w = HMAC(kunci turunan AUTH_SECRET, uid|nonce|w),
 *     w = floor((sekarang - t0) / 60 detik). Setiap 60 detik nomor berganti otomatis.
 *  3. Saat verifikasi, server menghitung ulang nomor jendela SAAT INI dan hanya menerima itu.
 *     Nomor jendela sebelumnya otomatis tidak berlaku (tidak ada masa tenggang).
 *  4. Setelah berhasil, cookie challenge dihapus dan sesi dibuat -> challenge tidak bisa dipakai lagi.
 *
 * Browser tidak pernah bisa menghitung nomor sendiri: ia hanya menerima nomor jendela aktif
 * dari GET /api/auth/code, yang mensyaratkan cookie challenge yang valid.
 */
export const CODE_PERIOD_SEC = 60;
export const CHALLENGE_TTL_SEC = 300; // 5 nomor berturut-turut; setelah itu harus login ulang
export const CODE_LEN = 6;

/** Kunci khusus verifikasi, diturunkan dari AUTH_SECRET (tidak memakai AUTH_SECRET mentah). */
const key = () => createHmac('sha256', authSecret()).update('dots|verification-key|v1').digest();

export const newNonce = () => randomBytes(16).toString('base64url');

function rawCode(uid: string, nonce: string, w: number, salt = '') {
  const h = createHmac('sha256', key()).update(`code|${uid}|${nonce}|${w}${salt}`).digest();
  const off = h[h.length - 1] & 0x0f; // dynamic truncation (seperti RFC 4226)
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 10 ** CODE_LEN).padStart(CODE_LEN, '0');
}

/** Nomor jendela w. Dijamin berbeda dari nomor jendela sebelumnya (nomor lama tidak pernah "muncul lagi" berurutan). */
export function codeFor(uid: string, nonce: string, w: number): string {
  const c = rawCode(uid, nonce, w);
  if (w > 0 && c === rawCode(uid, nonce, w - 1)) return rawCode(uid, nonce, w, '|r');
  return c;
}

export type Challenge = { uid: string; n: string; t0: number; exp: number };

/** Jendela aktif dari sebuah challenge, atau null bila challenge sudah berakhir. */
export function windowOf(ch: Pick<Challenge, 't0' | 'exp'>, nowMs = Date.now()) {
  const nowSec = nowMs / 1000;
  if (nowSec >= ch.exp || nowSec < ch.t0 - 5) return null;
  const w = Math.max(0, Math.floor((nowSec - ch.t0) / CODE_PERIOD_SEC));
  const start = ch.t0 + w * CODE_PERIOD_SEC;
  return { w, startMs: start * 1000, expiresAtMs: Math.min(start + CODE_PERIOD_SEC, ch.exp) * 1000 };
}

/** Nomor aktif + kapan berakhir (dipakai endpoint GET /api/auth/code). */
export function currentCode(ch: Challenge, nowMs = Date.now()) {
  const win = windowOf(ch, nowMs);
  if (!win) return null;
  return { code: codeFor(ch.uid, ch.n, win.w), window: win.w, expiresAt: win.expiresAtMs, serverNow: nowMs, challengeExpiresAt: ch.exp * 1000 };
}

export type CheckResult = 'ok' | 'expired_code' | 'wrong' | 'challenge_expired';

/**
 * Validasi di server. 'expired_code' = pengguna mengetik nomor jendela SEBELUMNYA (sudah kedaluwarsa):
 * ditolak, tetapi dibedakan dari salah ketik agar pesan ke pengguna jelas.
 */
export function checkCode(ch: Challenge, input: string, nowMs = Date.now()): CheckResult {
  const win = windowOf(ch, nowMs);
  if (!win) return 'challenge_expired';
  const v = String(input || '').replace(/\D/g, '');
  if (v.length !== CODE_LEN) return 'wrong';
  if (safeEq(v, codeFor(ch.uid, ch.n, win.w))) return 'ok';
  if (win.w > 0 && safeEq(v, codeFor(ch.uid, ch.n, win.w - 1))) return 'expired_code';
  return 'wrong';
}

export function safeEq(a: string, b: string) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
