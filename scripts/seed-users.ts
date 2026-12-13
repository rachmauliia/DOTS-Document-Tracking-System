import 'dotenv/config';
import { Pool } from 'pg';
import { upsertDummyUsers, USERS } from '../src/server/seed';
import { pgConfig } from '../src/server/pgConfig';
import { ensureSchema } from '../src/server/schema';

/**
 * Menambahkan akun dummy (minimal 1 per departemen) TANPA menghapus data apa pun.
 * Idempoten: dijalankan berulang kali tidak membuat user ganda (username yang sudah ada dilewati).
 * Password demo123 disimpan sebagai hash bcrypt, tidak pernah plaintext.
 * ⚠️ Untuk lingkungan uji/staging. Di production, akun dummy dengan password umum adalah celah keamanan.
 */
(async () => {
  const pool = new Pool(pgConfig(process.env.DATABASE_URL, 1));
  await ensureSchema(pool);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await upsertDummyUsers(c);
    await c.query('COMMIT');
    console.log(`✔ ${r.added.length} akun ditambahkan, ${r.skipped.length} sudah ada (dilewati, tidak ditimpa).`);
    console.table(USERS.map(u => ({ username: u.username, peran: u.role, tipe: u.status, departemen: u.deptId, status: r.added.includes(u.username) ? 'baru' : 'sudah ada' })));
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
})().catch(e => { console.error('✘ Seed akun dummy gagal:', e.message); process.exit(1); });
