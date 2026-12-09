/**
 * Pembatas percobaan sederhana di memori (sliding window).
 *
 * PENTING: di Vercel tiap instance serverless punya memori sendiri, jadi ini hanya
 * "best effort". Untuk perlindungan nyata, tambahkan juga aturan Rate Limit di
 * Vercel > Project > Firewall untuk path /api/auth/* (lihat SECURITY.md).
 */
const buckets = new Map<string, number[]>();

export function hit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= limit) {
    buckets.set(key, arr);
    return { ok: false, retryAfter: Math.ceil((windowMs - (now - arr[0])) / 1000) };
  }
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 5000) for (const [k, v] of buckets) if (!v.length || now - v[v.length - 1] > windowMs) buckets.delete(k);
  return { ok: true, retryAfter: 0 };
}
export const reset = (key: string) => buckets.delete(key);

/** IP klien. Di Vercel, x-real-ip / x-forwarded-for diisi oleh edge Vercel. */
export function clientIp(req: Request): string {
  return req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
}
