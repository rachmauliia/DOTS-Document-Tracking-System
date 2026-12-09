/**
 * Mengganti password satu akun (hanya UPDATE data, skema tidak berubah).
 *   npm run user:password -- rina.marlina 'PasswordBaruYangKuat!2026'
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import { pgConfig } from '../src/server/pgConfig';

const [username, pw] = process.argv.slice(2);
if (!username || !pw) { console.error("Pakai: npm run user:password -- <username> '<password baru>'"); process.exit(1); }
if (pw.length < 12) { console.error('Password minimal 12 karakter.'); process.exit(1); }

(async () => {
  const pool = new Pool(pgConfig(process.env.DATABASE_URL, 1));
  const r = await pool.query('UPDATE users SET password_hash=$2 WHERE username=$1', [username.toLowerCase(), await bcrypt.hash(pw, 12)]);
  console.log(r.rowCount ? 'Password diganti untuk ' + username : 'Username tidak ditemukan.');
  await pool.end();
})();
