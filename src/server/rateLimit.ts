import 'server-only';
import { createHash } from 'node:crypto';
import { query } from './db';

/**
 * Distributed fixed-window rate limiter backed by PostgreSQL (table rate_limits).
 * Works across all Vercel serverless instances (unlike an in-memory Map).
 * Keys are hashed so no raw IP / username / Telegram id is stored.
 */
const h = (k: string) => createHash('sha256').update(k).digest('hex');

export async function hit(key: string, limit: number, windowSec: number): Promise<{ ok: boolean; retryAfter: number; count: number }> {
  const rows = await query<{ count: number; retry: number }>(
    `INSERT INTO rate_limits(key, window_start, count) VALUES ($1, now(), 1)
     ON CONFLICT (key) DO UPDATE SET
       count        = CASE WHEN rate_limits.window_start <= now() - make_interval(secs => $2) THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start <= now() - make_interval(secs => $2) THEN now() ELSE rate_limits.window_start END
     RETURNING count, CEIL(EXTRACT(EPOCH FROM (window_start + make_interval(secs => $2) - now())))::int AS retry`,
    [h(key), windowSec]);
  if (Math.random() < 0.01) query(`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`).catch(() => {});
  const { count, retry } = rows[0];
  return { ok: count <= limit, retryAfter: Math.max(1, retry), count };
}

export const reset = (key: string) => query('DELETE FROM rate_limits WHERE key=$1', [h(key)]).then(() => undefined);

/**
 * Client IP. On Vercel, x-real-ip / x-forwarded-for are set by Vercel's edge and cannot be
 * spoofed by the client. Outside Vercel these headers are only trustworthy behind a proxy you control.
 */
export function clientIp(req: Request): string {
  return req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
}
