import { Pool, PoolClient } from 'pg';
import { pgConfig } from './pgConfig';
import { ensureSchema } from './schema';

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

/** Semua query aplikasi lewat sini: skema dipastikan sesuai kode dulu (lihat schema.ts). */
export const query = async <T = any>(text: string, params: any[] = []) => {
  const pool = getPool();
  await ensureSchema(pool);
  return pool.query(text, params).then(r => r.rows as T[]);
};

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const pool = getPool();
  await ensureSchema(pool);
  const c = await pool.connect();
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
