import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const sql = fs.readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8');
  console.log('Database:', await pool.query('SELECT current_database()'));
console.log('Menjalankan schema.sql...');

const result = await pool.query(sql);

console.log('Migrasi berhasil!');
console.log('Hasil:', result);
console.log('Tabel:', await pool.query(
  "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
));
  await pool.end();
})().catch(e => { console.error('✘ Migrasi gagal:', e.message); process.exit(1); });
