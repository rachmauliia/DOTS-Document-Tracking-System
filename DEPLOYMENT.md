# DOTS — Panduan Deploy (Vercel + Supabase Postgres)

Versi ini **tidak memakai Telegram** atau layanan pesan eksternal apa pun. Login = username + password (bcrypt)
→ nomor verifikasi internal (pop-up bar, berganti tiap 60 detik) → sesi cookie HttpOnly.
Panduan lama (Telegram + Supabase Auth) diganti karena arsitektur itu tidak pernah tersambung ke kode login yang berjalan.

## 1. Environment variables (Vercel → Settings → Environment Variables → Production)

| Variabel | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | ya | Supabase **Transaction pooler** (port 6543). |
| `AUTH_SECRET` | ya | `openssl rand -hex 32` (≥32 karakter). Menandatangani sesi & menurunkan kunci nomor verifikasi. Mengganti nilainya = semua sesi & challenge lama tidak berlaku. |
| `DATABASE_CA_CERT` | opsional | CA Supabase untuk verifikasi SSL penuh. |
| `SHOW_DEMO_LOGIN`, `ALLOW_RESET` | **jangan** di Production | Hanya untuk demo. |

Hapus variabel lama: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_GATEWAY_TOKEN`, `OTP_DEMO_CODE`.
Revoke token bot di @BotFather bila token pernah dibagikan.

## 2. Database
Tidak ada perubahan skema. Tidak perlu migrasi baru. `supabase/migrations/20261209…sql` (tabel Telegram/Supabase Auth)
**tidak dibutuhkan** oleh versi ini; jangan dijalankan. Jika sudah pernah dijalankan, tabelnya dibiarkan (tidak dihapus).

## 3. Deploy
1. Push branch `revisi-verifikasi-internal` (atau merge ke `main`) ke repo yang terhubung ke Vercel.
2. Vercel otomatis build (`npm install` → `npm run build`). Bila Root Directory repo bukan folder ini, set Root Directory = `dots-nextjs`.
3. Setelah mengubah env, **Redeploy**.

## 4. Smoke test production
1. Buka `/login` → isi username & password → pop-up bar hijau muncul dengan nomor 6 digit dan countdown 60.
2. Tunggu countdown habis → nomor berganti sendiri tanpa refresh.
3. Ketik nomor lama → ditolak "kedaluwarsa". Ketik nomor terbaru → masuk Dashboard.
4. Dashboard (Admin, bila >3 dokumen terlambat): tombol "Lihat semua (n)" ada di footer dalam card "Perlu Tindak Lanjut".
5. Vercel → Project → Logs: tidak ada error 500 dari `/api/auth/*`.

## 5. Cek Security Headers (target Grade A)
1. Buka https://securityheaders.com → masukkan `https://<domain-production>/login` (centang *Follow redirects*).
2. Header yang harus muncul: `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options`,
   `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`.
3. Alternatif: `curl -sI https://<domain-production>/login`.
4. Catatan: bila Vercel Deployment Protection aktif, pemindai mendapat halaman login Vercel (bukan DOTS); uji di domain production publik.

## 6. Rate limit (disarankan)
Pembatas percobaan di aplikasi berbasis memori (per instance serverless). Tambahkan aturan **Vercel Firewall → Rate Limiting**
untuk path `/api/auth/*` (mis. 30 request/menit per IP).

## 7. Uji lokal
```bash
npm install
npm run db:setup          # migrasi + seed ke DATABASE_URL lokal
npm run build && npm start
npm run test:verification # 13 tes unit nomor verifikasi
```
Uji browser: lihat komentar di `tests/browser-login.cjs` (butuh Playwright, server di port 3100, `SHOW_DEMO_LOGIN=true`).
