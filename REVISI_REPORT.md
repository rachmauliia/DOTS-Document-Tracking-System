# Laporan Revisi DOTS — Verifikasi Internal, UI Login, Security Headers, Dashboard

Tanggal: 11 Desember 2026 · Branch git: `revisi-verifikasi-internal`
Semua hasil di bawah berasal dari perintah yang benar-benar dijalankan di lingkungan uji Linux (Postgres lokal + build produksi Next.js).
**Belum dideploy ke Vercel.** Grade A **belum** diklaim (lihat bagian 8).

---

## 0. Catatan penting sebelum membaca

**a) Kondisi project yang diterima tidak bisa di-build.** File `src/server/telegram.ts` yang belum di-commit sudah ditulis ulang
(Telegram Gateway), tetapi `otp.ts`, route OTP, dan webhook masih mengimpor fungsi yang sudah hilang. Beberapa file lain
(`supabase.ts`, `schemas.ts`, `linking.ts`, `telegramBot.ts`) memakai paket `zod` / `@supabase/*` yang tidak ada di
`package.json`, sehingga build di Vercel akan gagal. Selain itu ada error lint `jsx-key` yang menggagalkan `npm run build`.

**b) Kritik atas permintaan verifikasi.** Nomor verifikasi ditampilkan di layar yang sama tempat ia diketik. Artinya ini
**bukan faktor kedua**: siapa pun yang tahu password juga melihat nomornya. Fungsinya hanya memastikan ada manusia
setelah password. Dibanding OTP Telegram (yang membuktikan kepemilikan HP), ini **penurunan keamanan**. Keamanan login
sekarang bertumpu pada password + rate limit. Bila butuh faktor kedua tanpa layanan eksternal, gunakan **TOTP**
(Google Authenticator / Microsoft Authenticator) — tetap internal, tanpa biaya, tanpa pengiriman pesan.

**c) Batas desain stateless.** Sesuai instruksi "jangan ubah struktur database", status challenge disimpan di cookie
bertanda tangan, bukan di tabel. Bila cookie `dots_pre` disalin sebelum dipakai, salinan itu masih bisa mengambil nomor
aktif sampai challenge berakhir (maks. 5 menit). Untuk sekali-pakai yang ketat lintas instance serverless, simpan
status challenge di database (keputusan Anda).

---

## 1. Daftar file yang dibuat atau dimodifikasi

**Dibuat**
| File | Fungsi |
|---|---|
| `src/server/verification.ts` | Pembangkit & validator nomor verifikasi (HMAC, jendela 60 detik). |
| `src/app/api/auth/code/route.ts` | `GET` nomor aktif + waktu kedaluwarsa (butuh cookie challenge). |
| `src/components/VerificationBar.tsx` | Pop-up bar nomor + countdown 60 detik + animasi. |
| `tests/verification.test.ts` | 13 tes unit (rotasi, kedaluwarsa, acak, validasi). `npm run test:verification` |
| `tests/browser-login.cjs` | Tes browser Playwright (alur login, rotasi 60 detik, CSP, layout dashboard). |
| `test-screenshots/*` | Screenshot hasil uji + log build + output tes. |
| `.env.example` | Daftar variabel lingkungan (tanpa nilai rahasia). |
| `REVISI_REPORT.md` | Laporan ini. |

**Dimodifikasi**
| File | Perubahan |
|---|---|
| `src/components/LoginView.tsx` | UI login baru sesuai referensi + langkah verifikasi baru. |
| `src/server/otp.ts` | Membuat challenge internal (bukan Telegram). |
| `src/app/api/auth/login/route.ts` | Respons tanpa link Telegram. |
| `src/app/api/auth/otp/route.ts` | Validasi nomor di server; tolak nomor lama; maks. 3× salah. |
| `src/app/api/auth/resend/route.ts` | Membuat challenge baru (nonce baru → semua nomor lama mati). |
| `src/app/globals.css` | Gaya halaman auth (`.au-*`), pop-up bar (`.vbar-*`), footer card dashboard (`.card-ft`). |
| `src/components/pages/DashboardPage.tsx` | "Lihat semua" masuk ke footer di dalam card. |
| `src/middleware.ts` | CSP: `unsafe-inline` gaya hanya di `style-src-attr`; komentar Telegram dihapus. |
| `next.config.mjs` | CSP `default-src 'none'` untuk `/api/*`. |
| `package.json` | Hapus `tg:setup`; tambah `test:verification`, `test:browser`. |
| `AppProvider.tsx`, `modals.tsx`, `MasterPage.tsx`, `ReportPage.tsx` | Hanya menambah prop `key` (error lint yang menggagalkan build). |
| `scripts/seed.ts`, `src/server/seed.ts`, `scripts/set-phone.ts` | Teks OTP `123456` / Telegram diperbarui. |
| `README.md`, `SECURITY.md`, `DEPLOYMENT.md` | Dokumentasi disesuaikan (tanpa Telegram). |
| `.gitignore` | Tambah `supabase/.temp/` (berisi project ref & pooler URL). |

**Dihapus dari project** (salinan cadangan tetap ada di luar project, tidak ikut zip):
`src/server/telegram.ts`, `telegramBot.ts`, `linking.ts`, `schemas.ts`, `supabase.ts`, `src/lib/phone.ts`,
`src/app/api/telegram/*` (webhook, link, webhook-info), `scripts/telegram-setup.ts`, `scripts/telegram-webhook.ts`,
`scripts/auth-sync.ts`, `supabase/functions/send-sms`, tes lama berbasis Telegram (`tests/e2e.mjs`, `run-e2e.sh`,
`browser-csp.mjs`, `mock-services.mjs`) dan `test-evidence/` lama.

---

## 2. Perubahan sistem verifikasi nomor

Alur:
1. `POST /api/auth/login` — password benar → server membuat **challenge**: `uid` + nonce acak 128-bit + waktu mulai `t0`,
   disimpan di cookie **HttpOnly** bertanda tangan `dots_pre` (berlaku 5 menit). JavaScript tidak bisa membacanya.
2. `GET /api/auth/code` — server menghitung nomor:
   `HMAC-SHA256(kunci turunan AUTH_SECRET, uid | nonce | w)` → 6 digit, dengan `w = floor((sekarang − t0) / 60 dtk)`.
   Mengembalikan `code`, `expiresAt`, `serverNow`, `challengeExpiresAt`. Respons `Cache-Control: no-store`.
3. Browser menghitung mundur memakai jam server dan otomatis meminta nomor baru saat 60 detik habis (tanpa refresh).
4. `POST /api/auth/otp` — server menghitung ulang nomor **jendela saat ini** dan hanya menerima itu.
   - Nomor jendela sebelumnya → ditolak, pesan "Nomor verifikasi sudah kedaluwarsa" (tidak dihitung salah ketik).
   - Salah ketik → maks. 3×, lalu harus login ulang. Ada juga batas per akun & per IP.
   - Berhasil → cookie challenge dihapus, sesi 8 jam dibuat.

Jaminan: nomor dibuat server (tidak bisa dihitung browser tanpa rahasia server); nomor berurutan selalu berbeda;
nomor lama tidak pernah diterima; tidak ada Telegram Bot API, webhook, Gateway, atau layanan pesan eksternal.
Kode demo statis `123456` (yang dulu bisa aktif di production bila Telegram belum diatur) **dihapus**.

## 3. Perubahan UI Login dan Authentication

Mengikuti gambar referensi:
- Judul tengah **KUJANG ID** + "Identity Provider" (warna hijau Kujang `#025E43`, bukan biru referensi).
- Kartu putih: **Sign in** / "Please enter your credentials below", 4 tombol metode
  (ESS/MSS/SAP, PISMART/Identik, DOF (Digital Office), DEMPLON), pemisah **or**, Username, Password dengan ikon mata
  (tampil/sembunyi), tombol **Sign in** penuh, teks Terms of Service.
- Tombol & input 50–52 px, sudut 10 px, tipografi 15–16 px, kartu maks. 500 px.

Penyimpangan yang disengaja:
- Ditambah toggle **TKO / TKNO**, karena server mewajibkan tipe akun yang cocok (fitur lama dipertahankan).
- Empat tombol "Sign in with …" **tidak melakukan SSO sungguhan** (tidak ada integrasi SSO di project); tombol menandai
  metode lalu memfokuskan kolom username — sama seperti pilihan metode di versi lama. Logo merek asli diganti badge huruf
  (tidak memakai aset merek pihak ketiga).
- Info "Lupa password? Hubungi IT Support ext. 1234" dipertahankan.

Langkah verifikasi: pop-up bar hijau berada **di atas kartu, di ruangnya sendiri** (tidak menimpa form), menempel di atas
layar saat digulir (berguna saat keyboard ponsel terbuka). Isi: nomor besar `123 456`, cincin countdown + progress bar,
sisa waktu sesi, animasi per digit saat nomor berganti, `aria-live` untuk pembaca layar. Tanpa `alert()` bawaan.
Mendukung mode gelap.

## 4. Perbaikan layout Dashboard

Masalah: tombol **"Lihat semua (n)"** di bagian "Perlu Tindak Lanjut" (Admin) dirender di `div.more` lepas **di luar card**,
tepat di atas card "Aktivitas Terbaru" yang berisi tombol **"Lihat semua riwayat"**.

Perbaikan: judul bagian, daftar dokumen, dan tombol kini berada di **satu card** (`section.card.todo`). Tombol berada di
**footer card** (`.card-ft`) dengan garis atas, rata kanan di desktop, selebar card di layar ≤800 px. Jarak antar card
tetap 16 px (12 px di mobile). Tidak ada tombol yang dihapus; gaya tombol (`btn o sm`) tetap sama.
Kurir & Penerima memakai struktur card yang sama (tanpa tombol, sesuai perilaku lama).

## 5. Konfigurasi Security Headers

| Header | Nilai | Sumber |
|---|---|---|
| Strict-Transport-Security | `max-age=63072000; includeSubDomains` | `next.config.mjs` (semua path) |
| Content-Security-Policy (halaman) | nonce per-request: `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic' 'wasm-unsafe-eval'; style-src 'self' 'nonce-…'; style-src-elem 'self' 'nonce-…'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests` (di Vercel) | `src/middleware.ts` |
| Content-Security-Policy (`/api/*`) | `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` | `next.config.mjs` |
| X-Content-Type-Options | `nosniff` | `next.config.mjs` |
| X-Frame-Options | `DENY` | `next.config.mjs` |
| Referrer-Policy | `strict-origin-when-cross-origin` | `next.config.mjs` |
| Permissions-Policy | `camera=(self), microphone=(), geolocation=(), payment=(), usb=(), …` | `next.config.mjs` |
| Cross-Origin-Opener-Policy | `same-origin` | `next.config.mjs` |
| Cross-Origin-Resource-Policy | `same-origin` | `next.config.mjs` |

Alasan teknis:
- **Tanpa `unsafe-eval`** di production (hanya di `next dev`). `wasm-unsafe-eval` dibutuhkan WebAssembly scan wajah (MediaPipe), bukan eval JavaScript.
- **`unsafe-inline` dibatasi ke `style-src-attr`**: React merender `style={{…}}` sebagai atribut; atribut style tidak bisa menjalankan skrip. `<style>` dan skrip wajib ber-nonce.
- **`camera=(self)`**: scan QR, foto bukti, dan scan wajah butuh kamera. `camera=()` akan mematikan fitur tersebut.
- Tidak ada header ganda/bertentangan: CSP halaman hanya dari middleware, CSP API hanya dari `next.config.mjs`. `vercel.json` tidak diperlukan.
- Supabase hanya diakses dari server (`pg`), jadi browser tidak perlu domain Supabase di `connect-src`.

## 6. Hasil `npm run build`

- Project (dengan ESLint + type-check): **sukses**, 0 error, 2 warning lama (variabel tidak terpakai `setCap`, `Badge` — di luar scope). Log: `test-screenshots/build-output.txt`.
- Instalasi bersih `npm ci` (setara Vercel): **sukses**. Log: `test-screenshots/build-output-npm-ci-bersih.txt`.
- Route baru `/api/auth/code` muncul; route `/api/telegram/*` sudah tidak ada.

## 7. Hasil pengujian

**Tes unit** (`npm run test:verification`) — 13/13 PASS: 6 digit numerik; tetap sama dalam 60 detik; berganti di detik 60;
`expiresAt` tepat; nomor aktif diterima; nomor lama ditolak (`expired_code`); nomor 2 jendela lalu ditolak; challenge
berakhir di 5 menit; nonce berbeda → nomor berbeda; 20.000 jendela tanpa nomor berurutan yang sama; distribusi acak;
input tidak valid ditolak. Output: `test-screenshots/unit-test-output.txt`.

**Tes API (curl)**: tanpa login → 410; login → challenge; nomor sama dalam satu jendela; salah → "Percobaan 1 dari 3";
benar → sesi; ulang setelah sukses → 410; POST lintas situs → 403; header `/api/*` berisi CSP ketat + `no-store`.

**Tes browser** (Chromium, build produksi) — 46/46 PASS (`test-screenshots/browser-test-output.txt`):
| Area | Ukuran | Hasil |
|---|---|---|
| Login & verifikasi | 1440×900, 820×1180, 390×844 | Tanpa horizontal overflow; pop-up tidak menimpa kartu/input; 0 error console |
| Alur penuh | 1280×860 | Nomor 6 digit tampil; countdown turun; nomor **berganti otomatis ±60 dtk tanpa reload**; nomor lama ditolak server; nomor baru → Dashboard; **0 pelanggaran CSP** |
| Dashboard Admin | 1440, 1024, 820, 390, 360 px | "Lihat semua (7)" **sepenuhnya di dalam card**; tidak bertumpuk dengan card "Aktivitas Terbaru" (jarak 16/12 px); tidak bertabrakan dengan "Lihat semua riwayat"; tanpa horizontal overflow; 0 error console/CSP |

Catatan jujur: satu error console 401 saat tes sengaja mengirim nomor kedaluwarsa adalah perilaku yang diharapkan
(browser mencatat setiap respons 4xx). Pengetikan nyata dengan keyboard diuji 12× berturut-turut: 12/12 berhasil.

## 8. Pengecekan Security Headers production & Grade A

**Status: BELUM TERVERIFIKASI — Grade A tidak diklaim.**
- Header di atas terbukti muncul pada respons build produksi lokal (`next start`).
- Deployment production (`dots1-roan.vercel.app`) tidak dapat diakses dari lingkungan pengujian (diblokir jaringan),
  dan project DOTS tidak ada di akun Vercel yang terhubung, sehingga deploy, log Vercel, dan pemindaian
  securityheaders.com tidak bisa dilakukan dari sini.
- Ekspektasi: dengan kedelapan header hadir dan CSP tanpa `unsafe-eval`, securityheaders.com biasanya memberi **A**
  (A+ tidak dijamin karena `style-src-attr 'unsafe-inline'`). Ini ekspektasi, **bukan** bukti.
- Langkah verifikasi: `DEPLOYMENT.md` bagian 5.

---

## Yang perlu Anda lakukan
1. Deploy branch ini → jalankan smoke test & cek securityheaders.com (`DEPLOYMENT.md`).
2. Hapus env `TELEGRAM_*`, `TELEGRAM_GATEWAY_TOKEN`, `OTP_DEMO_CODE` di Vercel; revoke token bot Telegram.
3. Ganti password akun demo (`npm run user:password`) dan pastikan `SHOW_DEMO_LOGIN`/`ALLOW_RESET` tidak aktif di Production.
4. Pertimbangkan TOTP bila verifikasi harus benar-benar menjadi faktor kedua.
5. `node_modules` tidak disertakan (versi Windows, ±700 MB). Jalankan `npm install` setelah ekstrak.
