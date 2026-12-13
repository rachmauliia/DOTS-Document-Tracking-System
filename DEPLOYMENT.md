# DOTS — Panduan Deploy (Vercel + Supabase Postgres)

Versi ini **tidak memakai Telegram** atau layanan pesan eksternal apa pun. Login = username + password (bcrypt)
→ nomor verifikasi internal (pop-up bar, berganti tiap 60 detik) → sesi cookie HttpOnly.
Panduan lama (Telegram + Supabase Auth) diganti karena arsitektur itu tidak pernah tersambung ke kode login yang berjalan.

## 0. Migrasi database (departemen & role)
**Sejak revisi 5 aplikasi memeriksa struktur database sendiri.** Pada query pertama tiap instance server, DOTS mengecek
katalog Postgres; bila tabel `departemen`, kolom `dept_id` atau trigger peran belum ada, `db/schema.sql` dijalankan otomatis
dalam satu transaksi berkunci (`pg_advisory_xact_lock`), jadi error *column "dept_id" does not exist* tidak muncul lagi
walau langkah migrasi terlupa. Bila gagal (mis. role database tanpa hak DDL), halaman menampilkan pesan jelas berisi
langkah perbaikan, bukan error SQL mentah. Matikan dengan env `DOTS_AUTO_MIGRATE=false` bila kebijakan Anda melarang DDL
dari aplikasi; dalam kasus itu jalankan migrasi manual. **Tetap disarankan menjalankan migrasi manual sebelum deploy**
supaya prosesnya terlihat dan bisa diperiksa.

`db/schema.sql` idempoten dan **tidak menghapus tabel/data**. Isinya terkait departemen & role:
- tabel `departemen` + 35 baris (`DEP-01`…`DEP-35`), RLS aktif;
- kolom `users.dept_id` dan `employees.dept_id` (FK ke `departemen`), diisi otomatis untuk data lama yang nama
  departemennya cocok (yang tidak cocok dibiarkan `NULL`);
- trigger `users_admin_hanya_adm`: role `admin` hanya boleh untuk `dept_id = 'DEP-05'` (ADM).

```bash
DATABASE_URL="<connection string Supabase>" npm run db:migrate   # BUKAN db:seed
```
Setelah migrasi, periksa admin lama yang belum sesuai aturan (trigger tidak mengubah data lama secara otomatis):
```sql
SELECT id, username, dept, dept_id FROM users WHERE role = 'admin' AND dept_id IS DISTINCT FROM 'DEP-05';
SELECT id, username, dept FROM users WHERE dept_id IS NULL;   -- departemen lama yang tidak cocok dengan 35 nama
```
Putuskan sendiri untuk tiap baris (pindahkan ke ADM: `UPDATE users SET dept_id='DEP-05', dept='Dept. Administrasi
Korporat (ADM)' WHERE id=...;` atau turunkan perannya). ⚠️ **Jangan jalankan `npm run db:seed` ke production**: seed
melakukan TRUNCATE dan mengisi data dummy.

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
1. Buka `/login` → kartu ringkas "Sign in" dengan 4 tombol **Sign in with …** (untuk akun TKO) dan form Username/Password (akun TKNO).
2. Klik **Sign in with PISMART/Identik** → layar penyedia (judul, kotak info, Username, Password, ← Back). Login dengan akun TKO.
3. Pop-up pill putih muncul di atas kartu dengan nomor 6 digit + hitung mundur 60 → nomor berganti sendiri tanpa refresh.
   Nomor lama ditolak "kedaluwarsa"; nomor terbaru → Dashboard.
4. Dashboard (Admin): filter Periode/Tampilan/Jenis aktivitas/Status, tooltip saat hover, klik batang → daftar detail.
5. Lonceng notifikasi → dropdown (bukan pindah halaman). Klik item → detail dokumen, badge berkurang. "Lihat Semua Notifikasi" → `/notifikasi`.
6. Registrasi → Tambah Dokumen → **Scan Barcode / QR** → izinkan kamera → arahkan ke stiker. Tutup modal → lampu kamera mati.
7. Handover (Kurir): tidak ada tombol Scan QR; tombol aksi seragam.
8. DevTools Console di semua halaman: 0 error. Vercel → Logs: tidak ada error 500.

## 5. Cek Security Headers (target Grade A) — WAJIB dilakukan di URL production
Hasil uji lokal (build produksi, lihat REVISI_REPORT.md) menunjukkan semua header terpasang, tetapi **grade resmi hanya sah
bila dipindai di domain production**:
1. Dari komputer Anda: `npm run check:headers -- https://<domain-production>` — memeriksa `/`, `/login`, `/api/state`
   (mengikuti redirect) dengan kriteria securityheaders.com dan menampilkan perkiraan grade tiap respons.
2. https://securityheaders.com → `https://<domain-production>/login`, centang *Follow redirects* → target **A**. A+ belum
   tentu tercapai: DOTS memakai `style-src-attr 'unsafe-inline'` untuk atribut `style=""` React dan
   `'wasm-unsafe-eval'` untuk pemindai barcode/wajah (WebAssembly); keduanya dibutuhkan fitur, bukan kelalaian.
3. Header yang harus muncul: `Strict-Transport-Security`, `Content-Security-Policy` (ber-nonce), `X-Frame-Options: DENY`,
   `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`,
   `Cross-Origin-Resource-Policy`, dan `Cache-Control: private, no-store…` di halaman HTML / `no-store` di `/api/*`.
4. Redirect HTTP→HTTPS: `curl -sI http://<domain-production>/login` → harus `308` ke `https://` (dilakukan Vercel).
5. Cookie: setelah login, DevTools → Application → Cookies → `dots_session` harus **Secure, HttpOnly, SameSite=Lax**
   (Secure aktif otomatis karena variabel `VERCEL` ada).
6. Tidak ada header yang membocorkan teknologi: `X-Powered-By` dimatikan (`poweredByHeader:false`). Header `server: Vercel`
   dan `x-vercel-id` berasal dari platform dan tidak memengaruhi grade.
7. Bila Vercel Deployment Protection aktif, pemindai mendapat halaman login Vercel (bukan DOTS); uji di domain production publik.

## 6. Rate limit (disarankan)
Pembatas percobaan di aplikasi berbasis memori (per instance serverless). Tambahkan aturan **Vercel Firewall → Rate Limiting**
untuk path `/api/auth/*` (mis. 30 request/menit per IP).

## 7. Uji lokal
```bash
npm install
npm run db:setup          # migrasi + seed ke DATABASE_URL lokal
npm run db:seed:users     # (opsional) hanya tambah akun dummy, tanpa menghapus data; aman diulang
npm run lint              # ESLint (0 error, 0 warning)
npm run build && SHOW_DEMO_LOGIN=true npm start
npm run test:verification # 13 tes unit nomor verifikasi
BASE_URL=http://localhost:3000 npm run test:browser   # 243 uji E2E Playwright (butuh Chromium + ffmpeg untuk uji kamera)
```
Suite E2E (`tests/e2e/`): `login`, `notif`, `handover`, `scanner`, `camera`, `charts`, `master`, `ui4`, `final5`, `crawl`. Bisa dijalankan sebagian:
`node tests/e2e/run-all.cjs scanner charts`. Uji memakai data seed (jalankan `npm run db:seed` dulu) dan mengubah status
"dibaca" notifikasi. Screenshot disimpan di `test-screenshots/e2e/` (ubah dengan `SHOTS=`).
