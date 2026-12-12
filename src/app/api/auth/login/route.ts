import bcrypt from 'bcryptjs';
import { handle, body } from '../../../../server/api';
import { query } from '../../../../server/db';
import { startOtp } from '../../../../server/otp';
import { clientIp, hit, reset } from '../../../../server/rateLimit';
import { LOGIN_PROVIDERS } from '../../../../lib/shared';

const DUMMY_HASH = '$2a$10$7EqJtq98hPqEX7fNZaFWoOa5pU1m0m3Z1f2xqkq3F0w1YgKQ4m3uW';

export const POST = (req: Request) => handle(async () => {
  const b = await body<{ tipe?: string; metode?: string; user: string; pass: string }>(req);
  // Tombol "Sign in with <provider>" = karyawan organik (TKO); form Username/Password di halaman awal = non-organik (TKNO).
  // Kredensial SELALU diverifikasi terhadap database DOTS (bcrypt). Belum ada federasi SSO ke sistem provider.
  const metode = b.metode == null || b.metode === '' ? '' : String(b.metode);
  if (metode && !(LOGIN_PROVIDERS as readonly string[]).includes(metode)) return Response.json({ error: 'Metode masuk tidak dikenal.' }, { status: 400 });
  const tipe = metode ? 'TKO' : (b.tipe === 'TKO' || b.tipe === 'TKNO' ? b.tipe : 'TKNO');
  const user = String(b.user || '').trim().toLowerCase().slice(0, 64);
  const pass = String(b.pass || '').slice(0, 200);
  const err = (error: string, status = 400) => Response.json({ error }, { status });
  if (!user) return err('Username wajib diisi.');
  if (!pass) return err('Password wajib diisi.');

  // Batas per IP (mencegah tebak password massal ke banyak akun) dan per username.
  const ip = hit('login-ip:' + clientIp(req), 20, 10 * 60_000);
  if (!ip.ok) return err('Terlalu banyak percobaan dari jaringan Anda. Coba lagi dalam ' + ip.retryAfter + ' detik.', 429);
  const lockKey = 'login-user:' + user;

  const u = (await query('SELECT * FROM users WHERE username=$1', [user]))[0];
  const ok = await bcrypt.compare(pass, u ? u.password_hash : DUMMY_HASH) && !!u; // waktu respons sama walau user tidak ada
  if (!ok) {
    const f = hit(lockKey, 3, 5 * 60_000);
    if (!f.ok) return err('Akun terkunci sementara setelah 3× gagal login. Coba lagi dalam ' + f.retryAfter + ' detik atau hubungi IT Support ext. 1234.', 429);
    return err('Username atau password salah.', 401);
  }
  if (u.status !== tipe) return err(u.status === 'TKO'
    ? 'Akun ini terdaftar sebagai TKO. Pilih tipe akun TKO, lalu masuk dengan username & password atau salah satu metode login.'
    : 'Akun ini terdaftar sebagai TKNO. Pilih tipe akun TKNO, lalu masuk dengan username & password dari IT Support.');
  reset(lockKey);

  const o = await startOtp(u.id);
  // Nomor HP TIDAK dikirim: verifikasi memakai nomor internal di layar, bukan SMS/WhatsApp ke nomor telepon.
  return { ok: true, akun: u.username, channel: o.channel, challengeExpiresAt: o.challengeExpiresAt };
});
