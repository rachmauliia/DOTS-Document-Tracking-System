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
- CSP: elemen `<style>`/stylesheet hanya dari situs sendiri atau ber-nonce (`style-src`/`style-src-elem 'self' 'nonce-…'`).
  `'unsafe-inline'` hanya tersisa di `style-src-attr`, karena React merender `style={{...}}` sebagai atribut;
  atribut style tidak bisa menjalankan skrip. Skrip tetap wajib ber-nonce, tanpa `unsafe-eval` di produksi.
- Respons `/api/*` diberi CSP `default-src 'none'` (dari `next.config.mjs`); halaman diberi CSP ber-nonce dari `middleware.ts`
  sehingga tidak ada dua header CSP pada satu respons.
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

## 3. Verifikasi login internal (pengganti OTP Telegram)

Telegram Bot API, webhook Telegram, dan layanan pesan eksternal **tidak dipakai lagi**. Setelah password benar:

1. Server membuat *challenge* (uid + nonce acak 128-bit + waktu mulai) di cookie HttpOnly bertanda tangan `dots_pre`, berlaku 5 menit.
2. Nomor 6 digit = HMAC(kunci turunan `AUTH_SECRET`, uid | nonce | jendela-60-detik). Browser mengambilnya dari
   `GET /api/auth/code` dan menampilkannya di pop-up bar; nomor berganti otomatis tiap 60 detik tanpa refresh.
3. `POST /api/auth/otp` menghitung ulang nomor **jendela saat ini** di server. Nomor jendela sebelumnya ditolak
   (tanpa masa tenggang); maks. 3× salah ketik; batas percobaan per akun & per IP.
4. Berhasil → cookie challenge dihapus, sesi dibuat. "Buat sesi verifikasi baru" mengganti nonce sehingga semua nomor lama mati.

**Batasan yang perlu dipahami:**
- Nomor ditampilkan di layar yang sama tempat ia diketik, jadi ini **bukan faktor kedua** (tidak membuktikan
  kepemilikan HP/perangkat lain). Ini hanya pemeriksaan kehadiran pengguna setelah password. Keamanan login kini
  praktis bergantung pada password + rate limit.
- Desain *stateless* (tanpa tabel baru): bila cookie `dots_pre` disalin sebelum dipakai, salinan itu tetap bisa
  mengambil nomor aktif sampai challenge berakhir (maks. 5 menit). Penyalin sudah harus memegang cookie HttpOnly
  milik browser yang lolos password. Untuk sekali-pakai yang ketat lintas instance serverless, simpan status challenge di database.
- Rate limit di memori hanya "best effort" di Vercel; tambahkan aturan Rate Limit di Vercel Firewall untuk `/api/auth/*`.

## 4. Kamera: scan wajah & pemindai barcode

- **Pemindai barcode/QR hanya di Registrasi.** Sesuai revisi, Scan QR di sisi kurir (modal Bukti Penyerahan) dihapus.
  Konsekuensinya: **tidak ada lagi pembuktian bahwa dokumen fisik yang diserahkan cocok dengan ID di sistem**; bukti
  tinggal foto dokumen (+ scan wajah untuk Rahasia). Server tetap menolak `qr` yang tidak cocok bila klien lama
  mengirimnya, jadi kompatibel ke belakang.
- **Multi-format.** `src/components/barcode.ts`: `BarcodeDetector` bawaan (semua format yang didukung perangkat),
  lalu **zxing-cpp** (paket `zxing-wasm`, WebAssembly yang **di-host sendiri** di `/zxing/zxing_reader.wasm`, tanpa CDN;
  CSP cukup `'wasm-unsafe-eval'` yang sudah ada untuk MediaPipe, **tanpa** `'unsafe-eval'` JavaScript), lalu cadangan
  ZXing-js + jsQR bila WebAssembly gagal dimuat. Teruji: QR, Data Matrix, Aztec, PDF417, Code 128, Code 39, Code 93,
  EAN-13, EAN-8, UPC-A, UPC-E, ITF, Codabar (tegak & diputar 90°, 2 kode dalam satu foto → pengguna memilih).
  Format lain yang didukung zxing-cpp (Micro QR, rMQR, MaxiCode, DataBar, MicroPDF417, ITF-14, dll.) ikut aktif
  tetapi **belum diuji** dengan gambar nyata. (Catatan koreksi: di revisi 2, Code 93 dinyatakan tidak terbaca karena
  "reader rusak"; ternyata gambar uji Code 93 dibuat tanpa digit cek wajib. Gambar sudah diperbaiki.)
- **Pencocokan ke database.** Hasil pindai selalu ditampilkan (format + isi asli). Kode yang sama dengan ID/QR dokumen
  yang ada → "sudah terdaftar" + tombol Lihat Dokumen (tidak bisa didaftarkan dua kali). Kode berformat ID tetapi
  belum ada → boleh dipakai registrasi. Isi lain (teks bebas, URL tanpa ID) → ditampilkan, ditandai "belum terdaftar
  dan bukan format ID", **tidak** dianggap ID valid.
- Isi kode **divalidasi ulang di server** (`resolveId` di `actions.ts`): hanya huruf/angka/minus, 4–30 karakter, belum
  dipakai dokumen lain. Bila QR berisi URL, diambil parameter `id/doc/code/kode/qr` atau segmen terakhir path.
- Kamera dimatikan saat kode diterima, saat tombol **Hentikan Kamera** ditekan, saat modal ditutup, dan saat tab disembunyikan. Kamera dipakai aplikasi lain
  (`NotReadableError`), izin ditolak, kamera tidak ada, atau kamera terputus → pesan jelas + tombol **Coba lagi**,
  dan selalu ada opsi **Baca dari gambar**.
- **Scan wajah** memakai MediaPipe Face Detector (di-host sendiri, tanpa CDN). Foto **hanya** diambil otomatis bila
  tepat satu wajah terdeteksi, cukup dekat, di tengah, cukup terang, dan stabil ±0,8 detik.
  Log WebAssembly MediaPipe/TFLite diarahkan sesuai tingkatnya (`routeWasmLog` di `camera.ts`, lewat `Module.printErr`
  resmi Emscripten): INFO → `console.info`, WARNING → `console.warn`, ERROR → tetap `console.error`. Sebelumnya semua
  stderr WASM menjadi `console.error`, sehingga "INFO: Created TensorFlow Lite XNNPACK delegate for CPU" tampil merah.
- **Nomor telepon tidak dipakai untuk verifikasi.** Respons `/api/auth/login` tidak lagi memuat nomor HP; layar
  verifikasi menampilkan username. Nomor 085881354496 tidak ada di kode/konfigurasi; bila tersimpan di database
  Anda, jalankan `db/hapus-nomor-085881354496.sql` (periksa dulu, lalu kosongkan).

**Yang perlu dipahami tentang scan wajah:**
- Ini **deteksi** wajah, bukan **pengenalan** wajah. Sistem memastikan ada satu wajah manusia di foto, tetapi
  **tidak** memastikan itu wajah penerima yang benar — DOTS tidak punya foto referensi penerima, dan menambahkannya
  berarti mengubah database.
- Tidak ada *liveness check*: foto wajah yang ditunjukkan ke kamera akan lolos (sudah dibuktikan saat pengujian).
- Deteksi berjalan di browser kurir. Kurir yang paham teknis bisa memanggil API langsung dengan gambar apa pun.
  Fungsinya sebagai **bukti foto yang lebih layak**, bukan kontrol keamanan yang kuat.

## 4a. Otorisasi peran (revisi 4)
- **Sumber kebenaran peran = database**, bukan frontend. `requireUser()` membaca ulang baris `users` pada setiap
  request, jadi perubahan peran di database langsung berlaku (token JWT tidak menyimpan hak akses yang dipercaya).
- **ADMIN hanya untuk Dept. Administrasi Korporat (`DEP-05`)**, ditegakkan trigger PostgreSQL
  `users_admin_hanya_adm` (BEFORE INSERT / UPDATE OF role, dept_id). Uji E2E `master` menjalankan
  `UPDATE users SET role='admin'` langsung ke database untuk user non-ADM dan memastikan ditolak.
- Tidak ada endpoint yang menerima `role` dari klien. Satu-satunya pembuatan user lewat aplikasi adalah Master Kurir,
  yang menulis role `kurir` secara tetap di SQL server dan menolak departemen ADM.
- Pilihan departemen di form hanya mengirim `deptId`; server memvalidasi ID itu ke tabel `departemen`.
- Batasan: trigger tidak mengoreksi admin lama yang sudah ada sebelum migrasi; periksa dengan query di
  `DEPLOYMENT.md` bagian 0.

## 4b. Revisi 5: sesi, data sensitif, header
- **Logout** menghapus cookie `dots_session` & `dots_pre` di server, membersihkan `sessionStorage`, lalu
  `location.replace('/login')` (riwayat diganti, tombol Back tidak kembali ke halaman ber-login). Halaman yang dipulihkan
  dari back/forward cache dimuat ulang sehingga server memeriksa sesi lagi. Diuji: setelah logout `/dashboard` → `/login`,
  `/api/state` → 401.
- Batasan yang tersisa: token sesi berbentuk JWT tanpa daftar pencabutan di server. Cookie dihapus saat logout, tetapi
  salinan token yang dicuri sebelum logout tetap berlaku sampai kedaluwarsa. Mitigasi saat ini: cookie HttpOnly+Secure+
  SameSite, dan peran dibaca ulang dari database tiap request. Pencabutan penuh butuh kolom versi sesi (perubahan skema).
- **Data ke klien**: respons `/api/state` diuji untuk 8 akun dari 7 departemen: tidak memuat `password_hash`, hash bcrypt,
  secret, maupun daftar karyawan untuk non-admin.
- **Migrasi otomatis** (`src/server/schema.ts`) hanya menjalankan `db/schema.sql` milik aplikasi (bukan input pengguna),
  dalam transaksi berkunci; bisa dimatikan dengan `DOTS_AUTO_MIGRATE=false`.
- **Header**: lihat bagian 1; audit `npm run check:headers -- https://<domain>`.

## 5. Yang WAJIB dilakukan di luar kode

1. **Ganti password semua akun.** Semua akun memakai `demo123`, yang tertulis di README. Tanpa ini, perbaikan lain
   tidak banyak berarti: siapa pun bisa login sebagai Admin. `npm run user:password -- rina.marlina '<password kuat>'`
2. **Cabut token Telegram** yang pernah dibagikan (bot tidak dipakai lagi; hapus variabel `TELEGRAM_*` di Vercel).
3. **Ganti password database** bila password Postgres lama di riwayat git `docker-compose.yml` (commit sebelum
   "Change PostgreSQL password to a placeholder") pernah dipakai di tempat lain, termasuk Supabase. Menghapus dari file
   tidak menghapusnya dari riwayat git.
4. Di Vercel: isi `AUTH_SECRET` (≥32 karakter), pastikan `SHOW_DEMO_LOGIN` dan `ALLOW_RESET` tidak bernilai `true`
   di Production.
5. **Rate limit di Vercel Firewall** untuk `/api/auth/*` (mis. 20 request/menit per IP). Pembatas di kode hanya
   berlaku per instance serverless, jadi tidak menjamin batas global.
6. Scan ulang header (securityheaders.com) setelah deploy. Grade A **belum diverifikasi** dari lingkungan pengembangan
   (domain production tidak dapat dijangkau dari sana); lihat DEPLOYMENT.md §5 untuk cara verifikasi.

## 6. Yang belum dicakup
- Tidak ada penetration test eksternal; pengujian dilakukan lokal (PostgreSQL 16 + build produksi Next.js).
- Logout tidak mencabut token di server (JWT 8 jam tetap sah sampai kedaluwarsa jika dicuri). Memperbaikinya butuh
  penyimpanan daftar token = perubahan database.
