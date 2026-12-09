/**
 * Mengisi nomor HP asli satu akun (dibutuhkan OTP Telegram; data seed memakai nomor tersamar).
 * Hanya UPDATE data, skema tidak berubah.
 *   npm run user:phone -- rina.marlina +6281234567890
 */
import 'dotenv/config';
import { Pool } from 'pg';
import { pgConfig } from '../src/server/pgConfig';

const [username, hp] = process.argv.slice(2);
if (!username || !hp || hp.replace(/\D/g, '').length < 10) { console.error('Pakai: npm run user:phone -- <username> +628xxxxxxxxxx'); process.exit(1); }

(async () => {
  const pool = new Pool(pgConfig(process.env.DATABASE_URL, 1));
  const r = await pool.query('UPDATE users SET hp=$2 WHERE username=$1', [username.toLowerCase(), hp.trim()]);
  console.log(r.rowCount ? 'Nomor HP diperbarui untuk ' + username : 'Username tidak ditemukan.');
  await pool.end();
})();
