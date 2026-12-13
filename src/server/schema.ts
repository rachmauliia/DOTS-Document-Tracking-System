import fs from 'node:fs';
import path from 'node:path';
import type { Pool } from 'pg';

/**
 * Pastikan struktur database sesuai kode (db/schema.sql) SEBELUM query pertama dijalankan.
 *
 * Masalah yang dicegah: kode revisi 4 membaca users.dept_id / tabel departemen. Bila aplikasi dijalankan ke
 * database lama tanpa `npm run db:migrate`, setiap halaman error "column dept_id does not exist".
 *
 * Cara kerja (sekali per proses server):
 *  1. Cek ringan di katalog Postgres: tabel/kolom/trigger yang dibutuhkan sudah ada? → selesai, tanpa DDL.
 *  2. Bila belum: jalankan db/schema.sql (idempoten: hanya CREATE/ALTER ... IF NOT EXISTS, tidak menghapus tabel
 *     maupun data) di dalam SATU transaksi dengan pg_advisory_xact_lock, sehingga beberapa instance serverless
 *     yang start bersamaan tidak menjalankan migrasi berbarengan, dan bila gagal semuanya di-rollback.
 *  3. Bila migrasi otomatis dimatikan (DOTS_AUTO_MIGRATE=false) atau gagal (mis. role DB tanpa hak DDL),
 *     lempar error yang jelas berisi langkah perbaikan, bukan error SQL mentah.
 */
const LOCK_KEY = 482113907; // kunci advisory khusus migrasi DOTS
const REQUIRED_SQL = `SELECT
  to_regclass('public.departemen') IS NOT NULL AS dept_tbl,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='dept_id') AS u_col,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='employees' AND column_name='dept_id') AS e_col,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='users_admin_hanya_adm' AND NOT tgisinternal) AS trg`;

export class SchemaNotReadyError extends Error {
  constructor(detail: string) {
    super(`Struktur database belum diperbarui untuk versi aplikasi ini (${detail}). ` +
      'Jalankan "npm run db:migrate" dengan DATABASE_URL yang sama, lalu muat ulang halaman. ' +
      'Perintah ini tidak menghapus tabel atau data.');
    this.name = 'SchemaNotReadyError';
  }
}

async function isReady(pool: Pick<Pool, 'query'>): Promise<boolean> {
  const r = (await pool.query(REQUIRED_SQL)).rows[0];
  return !!(r.dept_tbl && r.u_col && r.e_col && r.trg);
}

function readSchema(): string {
  // db/schema.sql ikut dibundel ke fungsi Vercel lewat outputFileTracingIncludes (next.config.mjs).
  return fs.readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8');
}

async function migrate(pool: Pool): Promise<void> {
  if (await isReady(pool)) return;
  if (/^(0|false|no|off)$/i.test(process.env.DOTS_AUTO_MIGRATE || '')) throw new SchemaNotReadyError('migrasi otomatis dimatikan');
  let sql: string;
  try { sql = readSchema(); } catch { throw new SchemaNotReadyError('file db/schema.sql tidak ditemukan di server'); }
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
    if (!(await isReady(c))) {
      await c.query(sql);
      console.info('[DOTS] Migrasi skema otomatis diterapkan (db/schema.sql).');
    }
    await c.query('COMMIT');
  } catch (e: any) {
    await c.query('ROLLBACK').catch(() => {});
    throw new SchemaNotReadyError('migrasi otomatis gagal: ' + (e?.message || e));
  } finally {
    c.release();
  }
}

const g = globalThis as unknown as { __dotsSchema?: Promise<void> };

/** Dipanggil sebelum setiap query; setelah sukses sekali, hanya mengembalikan promise yang sudah selesai. */
export function ensureSchema(pool: Pool): Promise<void> {
  if (!g.__dotsSchema) {
    g.__dotsSchema = migrate(pool).catch(e => { g.__dotsSchema = undefined; throw e; }); // gagal → dicoba lagi di request berikutnya
  }
  return g.__dotsSchema;
}
