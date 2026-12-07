import type { PoolConfig } from 'pg';

/**
 * Konfigurasi koneksi PostgreSQL yang aman untuk lokal maupun Supabase/Vercel.
 *
 * - Host lokal (localhost/127.0.0.1)  -> tanpa SSL.
 * - Host lain (mis. *.pooler.supabase.com) -> SSL aktif.
 *   Parameter `sslmode` di URL dibuang karena driver `pg` versi baru memperlakukan
 *   `sslmode=require` sebagai verifikasi sertifikat penuh, yang gagal dengan error
 *   "self-signed certificate in certificate chain" pada pooler Supabase.
 */
export function pgConfig(url = process.env.DATABASE_URL, max = 10): PoolConfig {
  if (!url) {
    throw new Error('DATABASE_URL belum diatur. Isi di .env (lokal) atau di Vercel > Settings > Environment Variables.');
  }
  const u = new URL(url);
  const isLocal = ['localhost', '127.0.0.1', '::1', 'db'].includes(u.hostname);
  u.searchParams.delete('sslmode');
  u.searchParams.delete('pgbouncer');
  return {
    connectionString: u.toString(),
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  };
}
