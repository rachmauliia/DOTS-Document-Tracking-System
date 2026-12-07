import { Pool, PoolClient } from 'pg';
import { pgConfig } from './pgConfig';

const g = globalThis as unknown as { __dotsPool?: Pool };

/**
 * Di Vercel (serverless) tiap instance fungsi punya pool sendiri, jadi pool dibuat kecil
 * (max 1) dan koneksi lewat Supabase Transaction Pooler (port 6543) yang menangani banyak klien.
 * Di lokal tetap max 10.
 */
export function getPool(): Pool {
  if (!g.__dotsPool) {
    g.__dotsPool = new Pool(pgConfig(process.env.DATABASE_URL, process.env.VERCEL ? 1 : 10));
  }
  return g.__dotsPool;
}

export const query = <T = any>(text: string, params: any[] = []) => getPool().query(text, params).then(r => r.rows as T[]);

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await getPool().connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
