import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { pgConfig } from '../src/server/pgConfig';

/**
 * Applies db/schema.sql (base tables, idempotent) and then every supabase/migrations/*.sql in name order.
 * All files are idempotent and non-destructive, so re-running is safe.
 * (On Supabase you may instead run the migration with `supabase db push` or the SQL editor.)
 */
(async () => {
  const pool = new Pool(pgConfig(process.env.DATABASE_URL, 1));
  const db = await pool.query('SELECT current_database() AS db');
  console.log('Database:', db.rows[0].db);
  const dir = path.join(process.cwd(), 'supabase', 'migrations');
  const files = [path.join(process.cwd(), 'db', 'schema.sql'),
    ...(fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort().map(f => path.join(dir, f)) : [])];
  for (const f of files) {
    console.log('Menjalankan', path.relative(process.cwd(), f), '...');
    await pool.query(fs.readFileSync(f, 'utf8'));
  }
  const t = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
  console.log('✔ Migrasi berhasil. Tabel:', t.rows.map(r => r.tablename).join(', '));
  await pool.end();
})().catch(e => { console.error('✘ Migrasi gagal:', e.message); process.exit(1); });
