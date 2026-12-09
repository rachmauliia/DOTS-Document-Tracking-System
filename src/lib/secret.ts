/**
 * Kunci penandatangan sesi (JWT). Dipakai di middleware (Edge) dan server (Node).
 *
 * Sebelumnya ada fallback 'dev-only-secret-...' yang juga aktif di produksi: jika AUTH_SECRET
 * lupa diisi di Vercel, siapa pun yang membaca kode bisa memalsukan cookie sesi sebagai Admin.
 * Sekarang di produksi aplikasi menolak berjalan (fail closed) bila AUTH_SECRET kosong/pendek.
 */
const DEV_FALLBACK = 'dev-only-secret-change-me-please-32chars-local-only';

export function authSecret(): Uint8Array {
  const s = process.env.AUTH_SECRET || '';
  if (s.length >= 32) return new TextEncoder().encode(s);
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET belum diatur atau kurang dari 32 karakter. Isi di Vercel > Settings > Environment Variables (openssl rand -hex 32).');
  }
  return new TextEncoder().encode(DEV_FALLBACK);
}
