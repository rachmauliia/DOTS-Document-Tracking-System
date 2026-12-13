import 'dotenv/config';
import { Pool } from 'pg';
import { resetAndSeed, USERS } from '../src/server/seed';
import { pgConfig } from '../src/server/pgConfig';
import { ensureSchema } from '../src/server/schema';

(async () => {
  const pool = new Pool(pgConfig(process.env.DATABASE_URL, 1));
  await ensureSchema(pool); // struktur tabel/kolom dipastikan terbaru sebelum mengisi data
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await resetAndSeed(c);
    await c.query('COMMIT');
    console.log('✔ Data dummy dimasukkan (semua tabel dokumen/pengguna dikosongkan dulu).\n');
    console.table(USERS.map(u => ({ role: u.role, nama: u.nama, username: u.username, tipe: u.status, departemen: u.deptId, password: 'demo123' })));
    console.log('Verifikasi: nomor 6 digit tampil di pop-up bar halaman login (berganti tiap 60 detik).');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
})().catch(e => { console.error('✘ Seed gagal:', e.message); process.exit(1); });
