# DOTS — Catatan Perbaikan Keamanan

Dokumen ini mencatat apa saja yang diubah untuk menindaklanjuti *Kesimpulan Audit Keamanan Website DOTS*,
apa yang **sudah** diuji, dan apa yang **belum/tidak bisa** diselesaikan lewat kode saja.

**Skema database tidak diubah.** `db/schema.sql` dan `src/server/seed.ts` sama persis dengan versi sebelumnya.
Tidak ada tabel atau kolom baru.

---

## 1. HTTP Security Headers

| Header | Nilai | Lokasi |
|---|---|---|
| Strict-Transport-Security | `max-age=63072000; includeSubDomains` | `next.config.mjs` |
| Content-Security-Policy | berbasis **nonce** per request, `strict-dynamic`, `frame-ancestors 'none'`, `object-src 'none'` | `src/middleware.ts` |
| X-Frame-Options | `DENY` | `next.config.mjs` |
| X-Content-Type-Options | `nosniff` | `next.config.mjs` |
| Referrer-Policy | `strict-origin-when-cross-origin` | `next.config.mjs` |
| Permissions-Policy | `camera=(self)`, mikrofon/lokasi/pembayaran/dll. dimatikan | `next.config.mjs` |
| Cross-Origin-Opener-Policy / Resource-Policy | `same-origin` | `next.config.mjs` |
| Cache-Control untuk `/api/*` | `no-store` | `next.config.mjs` |
| X-Powered-By | dihapus | `next.config.mjs` |

Catatan penting:
- **Permissions-Policy `camera=(self)`, bukan `camera=()`** seperti saran umum di laporan audit. `camera=()` akan
  mematikan scan QR, foto bukti, dan scan wajah. `(self)` artinya hanya situs DOTS sendiri yang boleh memakai kamera.
- CSP memakai `style-src 'unsafe-inline'` karena atribut `style={{...}}` React. Ini hanya untuk **gaya (CSS)**,
  bukan skrip; skrip tetap wajib ber-nonce.
- `wasm-unsafe-eval` dibutuhkan WebAssembly pendeteksi wajah. Ini **bukan** `unsafe-eval` (eval JavaScript tetap diblokir).
- Sudah diuji di browser: tidak ada pelanggaran CSP di halaman login, dashboard, registrasi, handover, scan QR, dan scan wajah.

## 2. Celah backend yang ditemukan saat review kode (dan sudah ditutup)

| # | Tingkat | Masalah | Perbaikan |
|---|---|---|---|
| 1 | **Kritis** | Token pra-OTP (diberikan setelah password benar) bisa disalin ke cookie `dots_session` dan langsung dipakai memanggil API → **OTP bisa dilewati**. | Token sekarang bertipe (`typ: session` / `typ: otp`); token pra-OTP ditolak sebagai sesi. Diuji: 401. |
| 2 | **Kritis** | `AUTH_SECRET` punya nilai bawaan di kode. Bila lupa diisi di Vercel, siapa pun bisa memalsukan sesi Admin. | Di produksi aplikasi menolak jalan bila `AUTH_SECRET` kosong/<32 karakter. |
| 3 | Tinggi | Batas 3× salah OTP hanya di browser; API OTP bisa ditebak tanpa batas. | Batas dihitung di server (per token, per akun, per IP). |
| 4 | Tinggi | Halaman login menampilkan **semua username + password demo** kecuali `SHOW_DEMO_LOGIN=false`. | Default dibalik: hanya tampil bila `SHOW_DEMO_LOGIN=true`. |
| 5 | Tinggi | Tombol Reset (hapus semua data) aktif kecuali `ALLOW_RESET=false`. | Default dibalik: hanya aktif bila `ALLOW_RESET=true`. |
| 6 | Tinggi | Akun kurir baru otomatis berpassword `demo123`. | Password awal acak 12 karakter, ditampilkan sekali ke Admin. |
| 7 | Sedang | Tidak ada perlindungan CSRF selain SameSite. | Request yang mengubah data dari origin lain ditolak (cek `Origin`/`Sec-Fetch-Site`). |
| 8 | Sedang | Validasi gambar bukti hanya melihat awalan teks `data:image/...`. | Isi file dicek dari *magic bytes* (JPEG/PNG/WEBP asli). |
| 9 | Sedang | Tidak ada batas panjang input. | Batas panjang nama, pengirim, catatan, alasan, data master. |
| 10 | Rendah | Nomor HP lengkap dikirim ke browser. | Dikirim dalam bentuk tersamar. |
| 11 | Rendah | Koneksi DB `rejectUnauthorized:false` (rentan MITM). | Opsi `DATABASE_CA_CERT` untuk verifikasi sertifikat penuh. |
| 12 | Rendah | `postcss` rentan (dependensi Next.js). | `overrides` ke versi aman. `npm audit`: 0 kerentanan. |

## 3. OTP via Telegram

Bot Telegram **tidak bisa** mengirim pesan ke nomor HP. Bot hanya bisa membalas orang yang sudah menekan *Start*,
dan nomor HP baru diketahui bila orang itu menekan **Bagikan Nomor Telepon**. Karena tidak boleh ada tabel baru,
alurnya dibuat *stateless*:

1. Password benar → aplikasi memberi link `t.me/<bot>?start=<token bertanda tangan, berlaku 5 menit>`.
2. Pengguna membuka bot → bot meminta **Bagikan Nomor Telepon**.
3. Nomor dari Telegram dicocokkan dengan `users.hp`. Bila cocok, bot mengirim OTP 6 digit.
4. OTP diturunkan dengan HMAC dari `AUTH_SECRET`, jadi server bisa memeriksanya tanpa menyimpan apa pun.

Jika `TELEGRAM_BOT_TOKEN` diisi, **OTP demo (`OTP_DEMO_CODE`) otomatis tidak berlaku lagi.**

### Langkah aktivasi
1. **Token yang dikirim di chat tidak bisa dipakai dan harus dianggap bocor.** Token bot yang valid berformat
   `1234567890:AAE...` (angka, titik dua, kode). Yang dikirim tidak punya bagian angka di depannya.
   Buka @BotFather → `/mybots` → pilih bot → **API Token → Revoke current token** → salin token baru yang lengkap.
2. Di Vercel → Settings → Environment Variables, tambahkan:
   - `TELEGRAM_BOT_TOKEN` = token baru
   - `TELEGRAM_BOT_USERNAME` = username bot tanpa `@`
   - `TELEGRAM_WEBHOOK_SECRET` = hasil `openssl rand -hex 32`
3. Redeploy.
4. Dari laptop (isi tiga variabel yang sama di `.env`): `npm run tg:setup -- https://dots1-roan.vercel.app`
5. **Isi nomor HP asli setiap akun.** Data seed memakai nomor tersamar (`+62 812-••••••-4471`) yang tidak mungkin
   cocok. Contoh: `npm run user:phone -- rina.marlina +6281234567890`. Ini hanya `UPDATE` data, skema tidak berubah.

Batasan: pinned message di chat bot dipakai sebagai penyimpan sesi sementara. Jika pengguna memulai dua login
bersamaan, hanya yang terakhir yang berlaku (perilaku yang wajar).

## 4. Kamera: scan wajah & scan QR

- **Scan QR** sekarang benar-benar membaca isi QR: memakai `BarcodeDetector` bawaan bila ada, dan **jsQR** sebagai
  cadangan sehingga jalan di iPhone/Safari, Firefox, dan Chrome Windows (versi lama hanya jalan di sebagian Chrome).
  Ada juga tombol **Baca dari gambar**.
- **Verifikasi QR saat penyerahan** (baru): kurir bisa memindai QR stiker dokumen. Bila isinya bukan ID/kode QR
  dokumen tersebut, ditolak di browser **dan** di server. Saat ini **opsional** agar dokumen tanpa stiker tetap bisa
  diserahkan; untuk mewajibkan, ubah pengecekan `qr` di `src/server/actions.ts` (aksi `deliver`).
- **Scan wajah** memakai MediaPipe Face Detector (di-host sendiri, tanpa CDN). Foto **hanya** diambil otomatis bila
  tepat satu wajah terdeteksi, cukup dekat, di tengah, cukup terang, dan stabil ±0,8 detik.

**Yang perlu dipahami tentang scan wajah:**
- Ini **deteksi** wajah, bukan **pengenalan** wajah. Sistem memastikan ada satu wajah manusia di foto, tetapi
  **tidak** memastikan itu wajah penerima yang benar — DOTS tidak punya foto referensi penerima, dan menambahkannya
  berarti mengubah database.
- Tidak ada *liveness check*: foto wajah yang ditunjukkan ke kamera akan lolos (sudah dibuktikan saat pengujian).
- Deteksi berjalan di browser kurir. Kurir yang paham teknis bisa memanggil API langsung dengan gambar apa pun.
  Fungsinya sebagai **bukti foto yang lebih layak**, bukan kontrol keamanan yang kuat.

## 5. Yang WAJIB dilakukan di luar kode

1. **Ganti password semua akun.** Semua akun memakai `demo123`, yang tertulis di README. Tanpa ini, perbaikan lain
   tidak banyak berarti: siapa pun bisa login sebagai Admin. `npm run user:password -- rina.marlina '<password kuat>'`
2. **Cabut token Telegram** yang sudah dikirim di chat (lihat bagian 3).
3. **Ganti password database** bila password Postgres lama di riwayat git `docker-compose.yml` (commit sebelum
   "Change PostgreSQL password to a placeholder") pernah dipakai di tempat lain, termasuk Supabase. Menghapus dari file
   tidak menghapusnya dari riwayat git.
4. Di Vercel: isi `AUTH_SECRET` (≥32 karakter), pastikan `SHOW_DEMO_LOGIN` dan `ALLOW_RESET` tidak bernilai `true`
   di Production.
5. **Rate limit di Vercel Firewall** untuk `/api/auth/*` (mis. 20 request/menit per IP). Pembatas di kode hanya
   berlaku per instance serverless, jadi tidak menjamin batas global.
6. Scan ulang header (securityheaders.com) setelah deploy.

## 6. Yang belum dicakup
- Tidak ada penetration test eksternal; pengujian dilakukan lokal (PostgreSQL 16 + build produksi Next.js).
- Telegram diuji dengan API Telegram tiruan (mock), karena token asli tidak tersedia. Uji sekali di produksi setelah aktivasi.
- Logout tidak mencabut token di server (JWT 8 jam tetap sah sampai kedaluwarsa jika dicuri). Memperbaikinya butuh
  penyimpanan daftar token = perubahan database.
