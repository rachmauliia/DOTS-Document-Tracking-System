import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { pgConfig } from '../src/server/pgConfig';

(async () => {
  const pool = new Pool(pgConfig(process.env.DATABASE_URL, 1));
  const sql = fs.readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8');
  const db = await pool.query('SELECT current_database() AS db');
  console.log('Database:', db.rows[0].db);
  console.log('Menjalankan schema.sql...');
  await pool.query(sql);
  const t = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
  console.log('✔ Migrasi berhasil. Tabel:', t.rows.map(r => r.tablename).join(', '));
  await pool.end();
})().catch(e => { console.error('✘ Migrasi gagal:', e.message); process.exit(1); });

