import { Pool, PoolClient } from 'pg';

const g = globalThis as unknown as { __dotsPool?: Pool };

export function getPool(): Pool {
  if (!g.__dotsPool) {
    g.__dotsPool = new Pool({
      connectionString: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/dots',
      max: 10,
    });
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
