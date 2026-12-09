import 'dotenv/config';
import { Pool } from 'pg';
import { resetAndSeed, USERS } from '../src/server/seed';
import { pgConfig } from '../src/server/pgConfig';

(async () => {
  const pool = new Pool(pgConfig(process.env.DATABASE_URL, 1));
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await resetAndSeed(c);
    await c.query('COMMIT');
    console.log('✔ Data dummy dimasukkan.\n');
    console.table(USERS.map(u => ({ role: u.role, nama: u.nama, username: u.username, tipe: u.status, password: 'demo123' })));
    console.log('OTP dikirim lewat Supabase Auth + Telegram (lihat DEPLOYMENT.md). Ganti password demo sebelum dipakai publik.');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
})().catch(e => { console.error('✘ Seed gagal:', e.message); process.exit(1); });
