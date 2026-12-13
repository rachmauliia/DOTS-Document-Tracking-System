# Laporan Revisi 5 DOTS — Final Optimization (departemen dari DB, akun dummy, dropdown, logout, tema, security header)

Tanggal: 13 Desember 2026 · Branch: `revisi-verifikasi-internal`
Semua angka di bawah berasal dari perintah yang **dijalankan**: build produksi (`next build` + `next start`) dan `next dev`,
PostgreSQL 16 lokal, uji browser Playwright/Chromium (perangkat **diemulasikan**). Bukti: `test-screenshots/revisi-5/`.
**Belum diuji di URL production Vercel** (tidak dapat dijangkau dari lingkungan saya) → **Grade A belum bisa diklaim**;
hasil header di bawah adalah audit lokal dengan kriteria securityheaders.com.

## 0. Error "column dept_id does not exist" (screenshot Anda) — penyebab & perbaikan
**Penyebab:** kode revisi 4 membaca kolom `users.dept_id`, tetapi database Anda masih berstruktur revisi 3 karena
`npm run db:migrate` belum dijalankan setelah mengganti kode. Kodenya benar; urutan setup yang terlewat.
**Perbaikan (akar masalah, bukan menyembunyikan error):** `src/server/schema.ts` — sebelum query pertama, aplikasi
memeriksa katalog Postgres; bila tabel/kolom/trigger belum ada, `db/schema.sql` (idempoten, tanpa DROP tabel/hapus data)
dijalankan otomatis dalam satu transaksi berkunci. Diuji pada salinan database bergaya revisi 3 (lihat bagian 5).

## 1. Perubahan yang diterapkan
| # | Permintaan | Hasil |
|---|---|---|
| 1 | Hapus Master Data Departemen, data tetap di DB, dropdown dari DB | Menu, halaman `/master/departemen` (kini 404) dan API ubah departemen dihapus. Tabel `departemen` (35 baris) **tidak disentuh**. Daftar departemen statis di kode (`DEPARTEMEN`, `ADM_LABEL`) **dihapus**: seed, registrasi (departemen asal = departemen admin dari DB) dan dropdown membaca tabel `departemen`. Relasi `users/employees.dept_id` tetap (FK). |
| 2 | Akun dummy ≥1 per departemen, hash, idempoten, dokumentasi | **47 akun** (2 Admin, 3 Kurir, 42 Penerima), semua 35 departemen terisi, 8 departemen punya 2 akun. Password `demo123` disimpan bcrypt. Baru: `npm run db:seed:users` → hanya menambah yang belum ada (`ON CONFLICT DO NOTHING`), dijalankan 2× = 0 duplikat. Tabel akun lengkap di README. |
| 3 | Semua dropdown responsif | 16 `<select>` di 7 halaman + 2 combobox (Departemen Tujuan, Penerima): tinggi ≥44px & font 16px di HP (mencegah zoom iOS), tidak keluar layar, opsi ikut tema gelap (`color-scheme`). Combobox: posisi otomatis (buka ke atas bila ruang bawah sempit, tinggi menyesuaikan layar/keyboard), opsi ≥48px di layar sentuh, navigasi keyboard + ARIA. |
| 4 | Tombol Logout | Efek hover (desktop), tekan/pressed (`scale .97` + warna merah lembut) di semua perangkat, fokus keyboard, status "Keluar…" dengan spinner, tanpa hover "lengket" di layar sentuh. Proses: cookie sesi dihapus server, `sessionStorage` dibersihkan, `location.replace('/login')`; halaman dari back/forward cache dimuat ulang. |
| 5 | Diagonal circular reveal tema | View Transitions API bawaan browser (tanpa library): lingkaran membesar dari **pojok kiri bawah** sampai menutup pojok kanan atas, 650 ms. Tanpa kedipan (satu snapshot). Fallback transisi warna untuk browser lama; **tanpa animasi** bila `prefers-reduced-motion`. |
| 6 | QA menyeluruh | Lihat bagian 3–5. |
| 7 | Security header | Audit + skrip `npm run check:headers -- https://<domain>` untuk memeriksa production. Lihat bagian 6. |
| + | Error `dept_id` (screenshot) | Migrasi skema otomatis & aman (bagian 0). |

## 2. File diubah / ditambah
**Baru:** `src/server/schema.ts` (pemeriksa & migrasi skema otomatis), `scripts/seed-users.ts`, `scripts/check-headers.mjs`,
`tests/e2e/final5.cjs`.
**Dihapus:** `src/app/(app)/master/departemen/page.tsx`.
**Diubah:** `src/server/db.ts`, `src/server/seed.ts`, `src/server/actions.ts`, `src/app/api/master/[kind]/route.ts`,
`src/app/api/master/[kind]/[id]/route.ts`, `src/lib/shared.ts`, `src/lib/icons.tsx`, `src/components/Shell.tsx`,
`src/components/AppProvider.tsx`, `src/components/ui.tsx` (`useDropFit`), `src/components/pages/MasterPage.tsx`,
`src/components/pages/RegistrationPage.tsx`, `src/app/globals.css`, `next.config.mjs` (schema.sql ikut dibundel ke Vercel),
`package.json` (skrip `db:seed:users`, `check:headers`), `scripts/seed.ts`, `tests/e2e/master.cjs`, `ui4.cjs`, `run-all.cjs`,
`README.md`, `DEPLOYMENT.md`, `SECURITY.md`. **Struktur database tidak diubah** pada revisi ini.

## 3. Build, lint, TypeScript
| Pemeriksaan | Hasil |
|---|---|
| `npx tsc --noEmit` | 0 error (`tsc-output.txt`) |
| `npm run lint` | 0 error, 0 warning (`lint-output.txt`) |
| `npm run build` | sukses |
| Unit test verifikasi | 13/13 PASS |
| E2E Playwright (10 suite) di repo | **264/264 PASS**, 0 error/warning konsol (`e2e-output-repo.txt`) |
| Salinan bersih ZIP: `npm ci` → lint → build → migrasi + seed DB kosong → E2E | `npm ci` 0 vulnerabilities, lint 0/0, build sukses, **E2E 264/264 PASS**, 0 error konsol, header audit A di semua respons (`build-output-zip-bersih.txt`, `e2e-output.txt`) |

## 4. Responsive & tema (emulasi Chromium)
360×740, 390×844 (HP), 820×1180 (tablet), 1440×900 (laptop), 1920×1080 (TV); terang & gelap:
semua dropdown di dalam layar dan ≥44px di perangkat sentuh, **0 horizontal overflow** di 7 halaman, popup profil/Logout
di dalam layar, combobox tidak terpotong. Circular reveal terukur `circle(0px at 0px 860px)` → `circle(1543px at 0px 860px)`
(pojok kiri bawah → menutup pojok kanan atas). Screenshot: `r5-*.png`.

## 5. Database & autentikasi
- Database bergaya revisi 3 (tanpa `dept_id`/tabel departemen) + `next dev` (kasus Anda): migrasi otomatis berjalan sekali,
  6 halaman 200 tanpa error, 0 console error, **24 dokumen & semua user tetap**, 0 user tanpa `dept_id`
  (`r5-dev-db-lama-dashboard.png`).
- `db:seed:users` ke DB lama: 8 akun ditambah, 39 dilewati; diulang: 0 ditambah. 0 duplikat username, 0 password plaintext.
- Login 8 akun dari 7 departemen (TKO form, TKO via DOF, TKNO; Admin, Kurir, Penerima): profil menampilkan peran &
  departemen dari DB; respons `/api/state` tanpa hash/secret; non-admin tidak bisa membuka Registrasi.
- Logout (HP & laptop): cookie sesi terhapus, tombol Back tetap di `/login`, `/dashboard` → `/login`, API → 401.
- Trigger DB menolak role ADMIN untuk user non-ADM (diuji dengan `UPDATE` langsung).

## 6. Audit security header (lokal, build produksi)
Semua respons (HTML, redirect, API, file statis, wasm, 404) memuat: `Strict-Transport-Security` (2 tahun,
includeSubDomains), `Content-Security-Policy` (nonce + `strict-dynamic`, tanpa `unsafe-eval`, tanpa wildcard,
`frame-ancestors 'none'`, `object-src 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (kamera hanya origin sendiri), plus COOP, CORP,
`X-Powered-By` dimatikan. `npm run check:headers` → **perkiraan grade A di semua respons** (`header-audit-lokal.txt`);
satu-satunya catatan: localhost bukan HTTPS.

## 7. Yang belum / perlu Anda lakukan
1. **Grade A resmi belum terverifikasi**: jalankan `npm run check:headers -- https://<domain>` dan securityheaders.com
   setelah deploy. A+ kemungkinan tidak tercapai karena `style-src-attr 'unsafe-inline'` (atribut style React) dan
   `'wasm-unsafe-eval'` (pemindai barcode/wajah). Keduanya dibutuhkan fitur.
2. **Uji perangkat asli**: semua uji memakai emulasi Chromium. Safari iOS/Firefox dan TV asli belum diuji. Circular reveal
   memerlukan View Transitions (Chrome/Edge 111+, Safari 18+, Firefox 144+); browser lain memakai fallback.
3. **Pencabutan sesi**: sesi JWT tidak punya daftar pencabutan di server (lihat SECURITY.md 4b).
4. **Jangan `db:seed` di production** (mengosongkan data). Untuk staging gunakan `db:seed:users`. Akun dummy ber-password
   sama tidak boleh ada di production.
5. Direktorat/kompartemen belum ada di sistem.

---

# Laporan Revisi 4 DOTS — Master Departemen, Role, Responsif, Tema & Grafik

Tanggal: 12 Desember 2026 · Branch: `revisi-verifikasi-internal`
Semua angka berasal dari perintah yang **dijalankan** pada build produksi lokal (`next build` + `next start`) dengan
PostgreSQL 16 berisi data seed, uji browser Playwright/Chromium (perangkat **diemulasikan**, bukan HP/TV fisik).
Bukti: `test-screenshots/revisi-4/`. **Belum dideploy** ke Vercel/Supabase production, **Grade A belum diklaim**.

## A. Ringkasan hasil uji

| Pemeriksaan | Hasil |
|---|---|
| `npm run lint` | 0 error, 0 warning (`lint-output.txt`) |
| `tsc --noEmit` / `npm run build` | sukses |
| Unit test verifikasi | 13/13 PASS (`unit-test-output.txt`) |
| Migrasi `db/schema.sql` di DB yang sudah berisi data revisi 3 | sukses, tanpa menghapus tabel; 35 departemen, 0 user tanpa `dept_id` setelah seed |
| E2E Playwright (9 suite, termasuk suite baru `ui4` & `master` diperluas) | **243/243 PASS**, 0 error/warning konsol (`e2e-output.txt`). Run pertama di DB lokal: 242/243 — 1 gagal karena kesalahan tes (nama departemen uji duplikat dari run sebelumnya, server benar menolak); tes diperbaiki |
| Salinan bersih ZIP (`npm ci` → lint → build → E2E di port lain) | `npm ci` 0 vulnerabilities, lint 0, build sukses, migrasi + seed ke DB kosong, **E2E 243/243 PASS** (`build-output-zip-bersih.txt`) |

## B. Kritik sebelum dipakai (baca ini dulu)

1. **Migrasi wajib sebelum deploy.** Kode baru membaca `departemen` dan `dept_id`. Bila kode dideploy tanpa
   `npm run db:migrate` ke Supabase, halaman akan error. Urutannya: migrasi → deploy. Jangan `db:seed` di production
   (seed melakukan TRUNCATE; data dummy akan menimpa data asli).
2. **Trigger admin tidak membersihkan data lama.** Bila di production sudah ada admin dari departemen selain ADM,
   ia tetap admin sampai Anda memutuskan. Query pemeriksaan ada di `DEPLOYMENT.md` bagian 0. Saya sengaja tidak
   menurunkan peran otomatis: itu perubahan data yang harus diputuskan pemilik sistem.
3. **Role tetap `admin/kurir/penerima` di database.** "USER" yang diminta diwujudkan sebagai label tampilan
   ("User · Kurir", "User · Penerima"). Saya tidak menambah role `user` karena itu mengubah constraint dan semua
   pengecekan hak akses tanpa manfaat fungsional. Jika auditor mensyaratkan nilai literal `USER` di database,
   itu perubahan terpisah.
4. **Direktorat/kompartemen tidak ditautkan** karena strukturnya tidak ada di sistem maupun di permintaan.
5. **Departemen lama yang namanya tidak cocok** dengan 35 nama dibiarkan `dept_id = NULL` (tidak ditebak). Periksa
   dengan query di `DEPLOYMENT.md` dan petakan manual.
6. **Uji perangkat = emulasi Chromium** (390×844 Android/iOS-like, 820 tablet, 1440 laptop, 1920 TV). Safari iOS
   asli dan browser TV belum diuji.

## C. Checklist permintaan

| # | Permintaan | Status | Bukti |
|---|---|---|---|
| 1 | 35 departemen di Master Data & database, nama/singkatan persis, searchable di Registrasi/Master Kurir, nama panjang terbaca | ✅ Tabel `departemen` + menu **Master Data → Departemen** (tambah/ubah/hapus, ID otomatis `DEP-36`…); `DeptPicker` bisa dicari nama/singkatan/ID; Departemen Tujuan menyaring penerima; teks panjang membungkus | `master-departemen.png`, `r4-registrasi-departemen.png`; uji `master`, `ui4` |
| 2 | Profil & Logout responsif | ✅ Popup baru (avatar, nama, @username, tipe, peran, departemen); Logout satu baris ikon+teks, tinggi ≥44px; posisi aman di layar kecil | `r4-profil-android-390/tablet-820/laptop-1440/tv-1920.png` |
| 3 | Badge status proporsional, mobile prioritas, tetap indikator | ✅ `.b` seragam 12px/22px, satu baris (diukur ≤22px di 390px pada Handover/Tracking/Dashboard); tetap `<span>`, bukan tombol | `r4-handover-badge-390.png` |
| 4 | Login TKO: form Username + Password seperti TKNO | ✅ Form *Username TKO* + Password + tombol Sign In gelap di halaman utama TKO; 4 metode login tetap ada di bawah "atau masuk melalui"; mekanisme autentikasi tidak diubah | `r4-login-tko-390.png` |
| 5 | Tombol Back konsisten, ikon besar, 44×44, state hover/active/focus | ✅ Komponen `BackBtn` (ikon 20px, stroke 2.4, aria-label "Kembali") dipakai di login & modal review | uji `ui4` (91×44px, fokus terlihat) |
| 6 | Hapus deskripsi panjang di bawah Master Data | ✅ Dihapus, tidak diganti | uji `master` |
| 7 | KPI dashboard lebih kecil/proporsional | ✅ Angka Indikator Penting 15–16px (dari ±22px), kartu statistik 24px (20px di HP) | `r4-dashboard-*.png` |
| 8 | Data dummy 35 departemen, ADM=ADMIN, lain=USER(Kurir/Penerima), validasi backend/DB | ✅ 39 akun fiktif: 2 Admin (ADM), 3 Kurir, 34 Penerima (1 per departemen non-ADM), 24 dokumen; trigger DB + validasi API | README; uji `master` (UPDATE langsung ke DB ditolak) |
| 9 | Transisi tema halus, simpan preferensi, reduced-motion | ✅ Kelas `theme-anim` hanya ±0,36 detik saat ganti tema; tersimpan di `localStorage`; tanpa animasi bila `prefers-reduced-motion` | uji `ui4` |
| 10 | Grafik report interaktif | ✅ Batang Jenis Dokumen & donut Status: hover/fokus keyboard/ketuk → sorot, redupkan lainnya, tooltip/nilai+persen di tengah, data asli; grafik aktivitas dashboard sudah interaktif sejak revisi 3 | `r4-report-desktop.png`, `r4-report-android.png` |
| 11 | QA, regresi, build, ZIP | ✅ Lihat bagian A | |

## D. File utama yang berubah
`db/schema.sql` (tabel departemen, dept_id, trigger), `src/lib/shared.ts` (DEPARTEMEN, roleLabel), `src/server/seed.ts`,
`src/server/actions.ts` (CRUD departemen, validasi kurir), `src/server/state.ts`, `src/app/api/master/*`,
`src/components/pages/MasterPage.tsx` (DeptPicker), `RegistrationPage.tsx`, `ReportPage.tsx`, `charts.tsx`
(Donut/HBars interaktif), `Shell.tsx` (popup profil), `LoginView.tsx` (form TKO), `ui.tsx` (BackBtn),
`AppProvider.tsx` (transisi tema), `globals.css`, `tests/e2e/master.cjs`, `tests/e2e/ui4.cjs` (baru).

---

# Laporan Revisi 3 DOTS — Master Data, Barcode, Login TKO/TKNO, Responsif

Tanggal: 12 Desember 2026 · Branch: `revisi-verifikasi-internal`
Semua angka berasal dari perintah yang **dijalankan**: build produksi lokal (`next build` + `next start`) dengan
PostgreSQL 16 berisi data seed, uji browser Playwright/Chromium. Bukti: `test-screenshots/revisi-3/`.
**Belum dideploy ke Vercel / Supabase production** dan **Grade A belum diklaim** (domain production tidak dapat
dijangkau dari lingkungan uji; proyek Supabase DOTS tidak ada di akun yang terhubung ke saya).

## A. Ringkasan hasil uji

| Pemeriksaan | Hasil |
|---|---|
| `npm run lint` | 0 error, 0 warning (`lint-output.txt`) |
| `npm ci` / `npm run build` (salinan bersih ZIP) | 0 vulnerabilities / sukses (`build-output-zip-bersih.txt`) |
| Unit test verifikasi | 13/13 PASS (`unit-test-output.txt`) |
| E2E Playwright (build produksi dari salinan bersih ZIP: `npm ci` → lint → build → seed → start) | **214/214 PASS**, 0 error/warning konsol tak terduga, 0 error/warning konsol tak terduga (`e2e-output.txt`) |
| Konsol saat scan wajah | 0 error. Masih ada 3 jenis **peringatan kuning** bawaan MediaPipe/Chromium WebGL (dicatat, tidak disembunyikan; lihat C.4) |

## B. Kritik sebelum dipakai

1. **Nomor 085881354496 tidak ada di kode.** Yang Anda lihat ("6285 588-••••-4496") adalah isi kolom `users.hp` di
   database **Anda**, yang ditampilkan di layar verifikasi. Saya menghapus *tampilannya* (server tidak lagi mengirim
   nomor HP saat login; layar verifikasi menampilkan username). Datanya sendiri **belum saya hapus**, karena saya
   tidak punya akses ke database production. Skrip `db/hapus-nomor-085881354496.sql` disediakan: jalankan langkah
   1 (periksa) dulu, baru langkah 2 (kosongkan). Bila nomor itu milik kurir, isi ulang No. HP resmi kurir lewat
   Master Kurir.
2. **Koreksi klaim revisi 2.** Saya sebelumnya menyatakan Code 93 tidak bisa dibaca karena "reader ZXing rusak".
   Penyebab sebenarnya: **gambar uji Code 93 saya tidak valid** (dibuat tanpa 2 digit cek wajib). Gambar sudah
   diperbaiki. Pemindai juga diganti ke **zxing-cpp (WebAssembly)** yang membaca Code 93 & UPC-E dan ±10–50× lebih
   cepat (0,5 detik vs 1,3–5 detik per gambar di uji).
3. **"Semua jenis barcode" tidak benar secara harfiah.** Yang **teruji**: 13 format di tabel D (tegak & diputar 90°).
   Format lain zxing-cpp (Micro QR, rMQR, MaxiCode, DataBar, MicroPDF417, ITF-14, Telepen, dll.) aktif tetapi
   **belum diuji** dengan gambar nyata. Keterbacaan nyata tetap bergantung pada fokus, cahaya, dan resolusi kamera.
4. **Gambar uji masih sintetis.** Foto stiker asli tidak pernah tersimpan sebagai file di lingkungan saya. Mohon uji di
   HP kurir/admin sungguhan (Chrome Android memakai pemindai bawaan; Chrome Windows/Firefox/Safari memakai zxing-cpp).
5. **Peringatan kuning MediaPipe** (C.4) bukan error, tetapi masih terlihat di DevTools. Menghilangkannya berarti
   menyembunyikan log, dan itu dilarang permintaan Anda.

## C. Rincian per butir

### C.1 Master Data – ID otomatis
- Field ID **read-only** (tidak bisa diketik/diedit, tidak bisa difokus), menampilkan ID berikutnya (`JD-006`, `KR-003`, …).
  Tanpa teks keterangan tambahan.
- **ID ditetapkan server** (`masterCreate` di `src/server/actions.ts`): ID dari klien diabaikan; nomor urut dihitung di dalam
  transaksi yang dikunci `pg_advisory_xact_lock` per tabel → dua admin yang menyimpan bersamaan tidak mendapat ID sama.
  Toast menampilkan ID yang benar-benar tersimpan. Struktur tabel tidak diubah.

### C.2 Nomor telepon 085881354496
- `grep` seluruh source, konfigurasi, skrip, seed: **tidak ditemukan**. Seed hanya berisi nomor tersamar (`+62 812-••••••-4471`, dst.).
- `/api/auth/login` tidak lagi mengirim `hp`; layar verifikasi: "Ketik nomor 6 digit … untuk akun **username**" (diuji 3 ukuran).
- Verifikasi tetap memakai nomor internal (tidak bergantung nomor telepon). Database: lihat B.1.

### C.3 Tooltip grafik
- Posisi dihitung dari **ukuran asli tooltip**: di samping batang (kanan, atau kiri bila tidak muat); bila tidak muat di
  kedua sisi → di atas batang. Selalu di dalam kontainer grafik. Versi ringkas (≤150 px, 11 px) di layar ≤480 px.
- Desktop: hover. Keyboard: Tab/Enter. **Layar sentuh: ketuk = tooltip, ketuk lagi = detail, ketuk di luar = tutup.**
- Uji: setiap batang di 1440/820/390 px → tooltip tidak keluar kontainer & tidak menutupi batang; uji sentuh terpisah.

### C.4 Scan wajah kurir – console error
- **Akar masalah:** runtime WebAssembly MediaPipe (Emscripten) menulis semua log TFLite ke stderr, dan stderr
  bawaan Emscripten adalah `console.error`. Karena itu pesan *INFO: Created TensorFlow Lite XNNPACK delegate for CPU*
  tampil merah dan memunculkan overlay Next.js "1 Issue".
- **Perbaikan:** `printErr` resmi Emscripten diberikan lewat `self.Module` (didukung loader MediaPipe). Fungsi
  `routeWasmLog` mengarahkan log per tingkat: INFO → `console.info`, WARNING → `console.warn`, ERROR/lainnya →
  **tetap `console.error`**. Tidak ada log yang dibuang.
- Tambahan: `detectForVideo` dibungkus try/catch → galat model dilaporkan ke UI (bukan error tak tertangani yang
  menghentikan loop secara diam-diam).
- Uji: detektor berjalan ("Wajah belum terdeteksi" dari kamera palsu); 0 console error; Batal/menutup modal mematikan
  kamera; scan bisa dibuka ulang. **Sisa peringatan kuning (bukan error):** `OpenGL error checking is disabled`,
  `Feedback manager requires a model with a single signature…` (keduanya dari MediaPipe), dan `GL Driver Message … GPU
  stall due to ReadPixels` (Chromium, terutama pada GPU software/headless). Wajah **tidak dicocokkan** dengan identitas
  (face matching). Sistem hanya memastikan ada satu wajah nyata; itu sudah begitu sejak awal.

### C.5 Pemindai barcode — lihat bagian D

### C.6 Notifikasi multi-perangkat
- Desktop: dropdown 380 px di dekat lonceng. Tablet (561–1024 px): panel 360 px. Ponsel: pop-up ringkas
  `min(360px, 100vw−20px)` × maks. **62% tinggi layar**, daftar di-scroll di dalam panel, tombol ×, klik luar/Escape
  menutup, "Lihat Semua Notifikasi" tetap satu-satunya jalan ke `/notifikasi`. Read/unread & badge tetap dari server.
- Uji 1440/820/390 px: panel ≤66% tinggi layar, tidak keluar viewport, tanpa scroll horizontal.

### C.7 Login awal TKO / TKNO
- "Pilih tipe akun" + segmen **TKO | TKNO** (TKO default) dikembalikan sesuai referensi.
- **TKO** → 4 tombol *Sign in with ESS/MSS/SAP, PISMART/Identik, DOF, DEMPLON* + catatan "Karyawan organik (TKO)…"
  → layar penyedia (Sign in with …, info, Username, Password, ← Back).
- **TKNO** → kotak "Tenaga Kerja Non-Organik · Gunakan username & password dari IT Support", *Username TKNO*, Password,
  tombol gelap **Sign In**, "Lupa password? **Hubungi IT Support ext. 1234**".
- Server memvalidasi tipe: akun TKNO ditolak di jalur TKO dan sebaliknya, dengan pesan yang mengarahkan ke tipe yang benar.

### C.8 Layout login & verifikasi
- Kontainer di tengah horizontal & vertikal ("safe centering": bila konten lebih tinggi dari layar/keyboard terbuka,
  tidak terpotong di atas). Kartu 400 px, padding 26/28 (ponsel 22/18), input & tombol ≥44 px, logo teks 24 px.
- Kotak nomor verifikasi otomatis di-scroll ke tengah saat difokus di ponsel (keyboard tidak menutupi).
- Uji 1440×900, 820×1180, 390×844: di tengah (selisih ≤24 px bila muat), tanpa scroll horizontal, tombol ≥44 px.
  Uji iOS/Android memakai emulasi viewport Chromium, **bukan perangkat fisik**.

## D. Pemindai barcode
Mesin: `BarcodeDetector` bawaan → **zxing-cpp** (`zxing-wasm` 3.1.9, wasm di-host sendiri, cache 7 hari) →
cadangan ZXing-js + jsQR. Fitur: tombol **Aktifkan / Hentikan Kamera**, umpan balik sukses (ikon + getar), satu hasil per
pemindaian (pemindaian berhenti setelah terbaca; bila ada beberapa kode, pengguna memilih), error kamera
ditolak/tidak ada/dipakai aplikasi lain/terputus + Coba lagi, "Baca dari gambar".

| Format (teruji) | Tegak | 90° | | Pencocokan | Hasil |
|---|---|---|---|---|---|
| QR, Data Matrix, Aztec, PDF417 | ✓ | ✓ | | ID dokumen yang sudah ada (DOTS-0101) | "sudah terdaftar" + **Lihat Dokumen** |
| Code 128, Code 39, **Code 93** | ✓ | ✓ | | ID baru (mis. DOTS-STK-0777) | "belum terdaftar, dapat dipakai registrasi" + Gunakan Data Ini |
| EAN-13, EAN-8, UPC-A, **UPC-E** | ✓ | ✓ | | Teks bebas ("Halo, ini teks bebas!") | isi ditampilkan + "bukan format ID", tidak bisa dipakai |
| ITF, Codabar | ✓ | ✓ | | 2 QR dalam satu foto | keduanya terdeteksi → pilih |

Kamera langsung (kamera palsu Chromium): 2 QR, Code 128 diputar, Code 93, UPC-E diputar, EAN-13 → terbaca; Hentikan/Aktifkan
3× berturut-turut → stream benar-benar mati; modal muat di 390 px. Waktu baca gambar 0,2–0,6 detik.

## E. File diubah (Revisi 3)
- **Baru:** `db/hapus-nomor-085881354496.sql`, fixture `qr-terdaftar.jpg`, `qr-teks-bebas.jpg`; fixture `code93*.jpg` dibuat ulang (valid).
- **Diubah:** `LoginView.tsx`, `barcode.ts`, `camera.ts`, `charts.tsx`, `modals.tsx`, `pages/MasterPage.tsx`,
  `server/actions.ts`, `app/api/auth/login/route.ts`, `middleware.ts` (aset `/zxing/` dikecualikan), `next.config.mjs`,
  `globals.css` (blok v27), `scripts/copy-mediapipe.mjs` (+ salin wasm zxing), `package.json` (+`zxing-wasm`),
  uji `tests/e2e/*`, README, SECURITY.
- **Database:** tidak ada perubahan struktur. Tidak ada API eksternal baru. Tidak ada secret di frontend.

## F. Checklist

| Komponen | Status |
|---|---|
| Master Data ID otomatis, tidak dapat diketik | ✅ diuji (read-only, tersimpan di DB, 3 simpan bersamaan → 3 ID berbeda) |
| Nomor telepon lama | ✅ tidak ada di kode, tidak ditampilkan · ⏳ data DB: jalankan skrip SQL |
| Tooltip grafik responsif (hover, tap, keyboard) | ✅ diuji 3 ukuran + sentuh |
| Face recognition tanpa runtime error | ✅ 0 error (peringatan kuning bawaan library tetap ada) |
| Barcode multi-format + pencocokan database | ✅ 13 format teruji |
| Notifikasi pop-up ringkas multi-device | ✅ diuji 3 ukuran |
| Login TKO & TKNO | ✅ |
| Layout login & verifikasi di tengah, responsif | ✅ (emulasi viewport) |
| Console | ✅ 0 error |
| Build | ✅ SUCCESS |
| Deployment production | ⏳ belum dideploy/diuji di Vercel; Grade A belum diverifikasi |

---

# (Arsip) Revisi 2 — Final QA

Tanggal: 12 Desember 2026 · Branch git: `revisi-verifikasi-internal` (commit di atas `2f7c9ce`)
Semua angka di bawah berasal dari perintah yang **benar-benar dijalankan** pada salinan bersih hasil ekstrak ZIP ini
(`npm ci` → `npm run lint` → `npm run build` → `npm start` + PostgreSQL 16 lokal berisi data seed). Log lengkap ada di
`test-screenshots/revisi-2-qa/`.

**Belum dideploy ke Vercel dan Grade A belum diklaim**: domain production tidak dapat dijangkau dari lingkungan uji
(diblokir jaringan), jadi header hanya diverifikasi pada build produksi lokal. Langkah verifikasi di production ada di
DEPLOYMENT.md §5.

---

## A. Kritik dulu (sesuai preferensi Anda)

1. **Kekhawatiran utama: menghapus Scan QR di sisi kurir melemahkan bukti serah-terima.** Sebelumnya QR membuktikan
   dokumen fisik yang diserahkan = ID di sistem. Sekarang bukti tinggal foto (+ wajah untuk Rahasia), dan kurir bisa
   salah serah dokumen tanpa terdeteksi. Saya tetap menjalankannya karena diminta, tetapi kalau alasannya "QR kurir
   sering gagal terbaca", akar masalahnya adalah pembaca QR lama (jsQR saja). Pembaca baru (ZXing + BarcodeDetector)
   jauh lebih kuat dan bisa dipakai lagi di sisi kurir sebagai *opsional* bila Anda berubah pikiran.
2. **Asumsi terlemah: "tombol Sign in with ESS/PISMART/DOF/DEMPLON = login ke sistem tersebut".** Tidak. Tanpa
   endpoint OAuth/SAML/LDAP resmi dari tiap sistem (dan izin TI), tombol itu hanya memilih *jalur* login: kredensial
   tetap diverifikasi ke **database DOTS** (bcrypt), dan server menolak akun yang tipe-nya tidak cocok
   (TKO wajib lewat tombol penyedia, TKNO lewat form utama). Ini **bukan simulasi** (tidak ada login palsu), tetapi juga
   **bukan SSO**. Pengguna bisa mengira password PISMART-nya dipakai; label di layar menyebut "Please enter your
   credentials". Pertimbangkan teks bantuan "gunakan akun DOTS Anda" sampai SSO benar-benar tersedia.
3. **Argumen tandingan terkuat untuk nomor verifikasi:** nomor tampil di layar yang sama tempat ia diketik, jadi ini
   **bukan faktor kedua** (sudah saya sampaikan di Revisi 1 dan tetap berlaku). Pop-up baru hanya mengubah tampilan.
4. **Yang terlalu optimis di permintaan:**
   - "Grade A di production": tidak bisa saya buktikan dari sini.
   - "Barcode semua format": 2 format (Code 93, UPC-E) tidak terbaca oleh ZXing-js di browser tanpa BarcodeDetector
     (Chrome Windows, Firefox, Safari). Rinciannya di bagian D.
   - Foto contoh stiker yang Anda kirim di chat tidak tersimpan sebagai file di lingkungan saya. Saya menguji dengan
     gambar sintetis yang meniru kondisinya (2 stiker QR "DILARANG MELEPAS STIKER", diputar ±90°, di permukaan abu-abu
     bertekstur, sedikit buram). **Mohon uji ulang dengan foto asli** (tombol *Baca dari gambar* di pemindai).

## B. Ringkasan hasil uji (salinan bersih dari ZIP)

| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| `npm ci` | OK, 0 vulnerabilities | — |
| `npm run lint` | **0 error, 0 warning** | `lint-output.txt` |
| `npm run build` | **Sukses** (lint + type-check) | `build-output-npm-ci-bersih.txt` |
| Unit test verifikasi | **13/13 PASS** | `unit-test-output.txt` |
| E2E Playwright (build produksi) | **148/148 PASS** | `e2e-output.txt` |
| Error/warning konsol selama seluruh E2E | **0** (termasuk 0 CSP, 0 hydration, 0 HTTP 5xx) | `e2e-output.txt` |
| Konsol `npm run dev` (dev server) | **0** (sebelumnya 16 error CSP + 1 hydration per halaman) | bagian C.5 |
| Header keamanan (lokal) | Semua header target terpasang | `security-headers-lokal.txt` |
| Grade securityheaders.com production | **Belum diuji** (production tidak terjangkau) | DEPLOYMENT.md §5 |

## C. Rincian per butir permintaan

### C.1 Kurir: Scan QR dihapus, alur serah-terima tetap
- `modals.tsx`: blok "Verifikasi QR Dokumen" dihapus dari modal **Bukti Penyerahan**; `EvDraft` tidak lagi punya `qr`.
- Server (`actions.ts`) tidak diubah: `qr` tetap opsional dan tetap ditolak bila tidak cocok (kompatibel dengan klien lama).
- Uji: halaman Handover kurir dan modal Bukti Penyerahan tidak berisi "QR" pada 1440/1024/390 px; foto dokumen & scan wajah tetap.

### C.2 Tombol Handover konsisten
- Satu komponen `.rbtn` untuk tabel, list, dan kartu: tinggi 36 px (44 px di layar sentuh), font 13 px/600, radius 8 px,
  ikon + label ringkas: **Catat Diserahkan**, **Catat Belum Diterima** (varian amber), **Konfirmasi Diterima**,
  **Pilih Kurir & Kirim**. Judul lengkap tetap ada di `title`/`aria-label`.
- Tabel desktop: tombol aksi ditumpuk dengan **lebar sama (184 px)**, tombol detail (mata) 36×36 di sampingnya.
- State: hover, active (turun 1 px), `:focus-visible` (ring), disabled/`aria-busy` (opacity .55).
- Uji (9 kombinasi ukuran × tampilan): semua tombol satu tinggi, satu ukuran font, satu radius, teks satu baris.

### C.3 Deskripsi login
"Masuk ke DOTS, sistem pelacakan dokumen digital PT Pupuk Kujang." (1 kalimat).

### C.4 Pemindai barcode (Registrasi) — lihat bagian D

### C.5 16 error konsol — akar masalah
- **16× "Applying inline style violates … style-src-elem … nonce"** per halaman di `npm run dev`: Next.js dev menyisipkan
  `<style>` tanpa nonce (HMR & overlay). Karena CSP memuat nonce, browser mengabaikan `'unsafe-inline'`.
  Perbaikan (`middleware.ts`): **hanya saat dev**, `style-src 'self' 'unsafe-inline'` tanpa nonce. Produksi tidak berubah
  (nonce + `style-src-attr 'unsafe-inline'` untuk atribut `style` React).
- **1× hydration mismatch pada `<script nonce>`**: browser menyembunyikan atribut nonce dari DOM (fitur keamanan), sehingga
  React melihat `nonce=""` ≠ nilai server. Perbaikan: `suppressHydrationWarning` pada script tema di `layout.tsx`.
- Tidak ada `console.clear`/penekanan log. Pemindai baru juga sengaja tidak memakai `MultiFormatReader` ZXing karena ia
  mencetak `console.warn` di setiap frame tanpa kode.

### C.6 Grafik dashboard interaktif (`charts.tsx` → `ActivityPanel`)
- Data **nyata** dari riwayat dokumen (`document_history` via state server yang sudah difilter per peran). Tidak ada data dummy.
- Filter: **Periode** (7/30/90 hari/Kustom dengan validasi rentang), **Tampilan** (Harian/Mingguan, otomatis mingguan bila
  >45 hari), **Jenis aktivitas** (5 jenis: Registrasi, Diambil kurir, Penyerahan, Belum diterima, Konfirmasi), **Status dokumen**.
- Batang bertumpuk per jenis + **tooltip** (mouse & fokus keyboard), **legenda toggle** (`aria-pressed`), klik batang atau
  segmen donut → **panel detail** berisi dokumen; klik baris → detail dokumen. **Empty state** + tombol Reset filter.
- Responsif: 1440/820/390 px tanpa scroll horizontal.

### C.7 Ukuran layout KUJANG ID
Kartu 420 px (sebelumnya 500 px), padding 28/30 px, judul 22 px, input & tombol 44 px, font 14 px, brand 26 px.

### C.8 Layar per penyedia
Klik tombol penyedia → layar "Sign in with **<penyedia>**", "Please enter your credentials below", kotak info (contoh
PISMART: *Untuk TKO, PKWT, dan Penugasan PI.*), Username, Password (ikon mata), Sign in, **← Back**, Terms. Server
(`/api/auth/login`) menerima `metode` hanya dari daftar `LOGIN_PROVIDERS` dan mencocokkan tipe akun. Lihat kritik A.2.

### C.9 Badge error kiri bawah
Itu indikator "Issues" Next.js **mode dev** yang tampil tanpa gaya karena `<style>`-nya diblokir CSP (C.5). Setelah
perbaikan, indikator tampil normal (lingkaran "N") dan **tidak ada di build produksi**.

### C.10 Security headers (diverifikasi lokal, bukan production)
| Header | Nilai |
|---|---|
| Strict-Transport-Security | `max-age=63072000; includeSubDomains` |
| Content-Security-Policy | nonce per request + `strict-dynamic`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests` (di Vercel) |
| X-Content-Type-Options | `nosniff` |
| X-Frame-Options | `DENY` |
| Referrer-Policy | `strict-origin-when-cross-origin` |
| Permissions-Policy | `camera=(self)` (dibutuhkan pemindai & scan wajah), fitur lain `()` |
| Cross-Origin-Opener-Policy / Resource-Policy | `same-origin` / `same-origin` |
| Cache-Control | **baru:** halaman HTML `private, no-store, max-age=0, must-revalidate`; `/api/*` `no-store` |
| X-Powered-By | tidak dikirim |

Cookie sesi & challenge: **HttpOnly; SameSite=Lax; Secure** (Secure aktif bila `VERCEL` ada; diverifikasi dengan
`VERCEL=1 next start` → `Secure; HttpOnly; SameSite=lax; Priority=high`). POST lintas situs ke API → 403.
HTTP→HTTPS ditangani Vercel (308) — **cek di production**. Perkiraan saya: semua header yang dinilai securityheaders.com
ada, jadi **A** realistis; **A+ tidak**, karena CSP masih memuat `'unsafe-inline'` (dibatasi ke `style-src-attr`).

### C.11–C.12 Pengujian & checklist — lihat bagian B dan F

### C.13 Pop-up, warna, notifikasi
- **A. Pop-up nomor verifikasi**: pill putih (radius 999 px), lingkaran ikon perisai di kiri, chip nomor monospace, pill
  hitung mundur dengan progres (amber saat ≤10 detik). Rotasi otomatis tetap. Tidak menutupi form (diuji di 3 ukuran).
- **B. Palet**: `--pri #1E7B5C` (kontras 5,3:1 terhadap putih, lulus WCAG AA), menu aktif berupa tint + garis aksen
  (bukan blok hijau), toast abu gelap netral, fokus ring lembut. Mode gelap ikut disesuaikan.
- **C. Dropdown notifikasi**: lonceng membuka panel (6 terbaru, tanda belum dibaca, badge jumlah). Klik item → tandai
  dibaca di DB (`POST /api/notifs {id}`, dibatasi `user_id` pemilik) lalu membuka detail dokumen terkait (aksi sesuai peran
  ada di detail). "Tandai semua dibaca". **Hanya** "Lihat Semua Notifikasi" yang pindah ke `/notifikasi`. Tutup lewat klik
  di luar, Escape, atau tombol ×. Di ponsel panel menempel ke viewport (tidak terpotong). Item unik per id. Notifikasi
  sudah per pengguna di server (berbasis peran).

## D. Pemindai barcode — detail & keterbatasan
Urutan mesin: `BarcodeDetector` bawaan (semua format yang didukung perangkat) → **ZXing** `@zxing/library` 0.23
(JavaScript murni, tanpa `eval`, CSP tidak dilonggarkan) → jsQR (QR). Fitur: izin kamera, umpan balik sukses (ikon + getar),
isi otomatis form, error jelas (kamera ditolak/tidak ada/dipakai aplikasi lain/terputus + **Coba lagi**), kode tidak
dikenali, kode terbaca tapi format ID tidak valid (isi asli ditampilkan), URL di QR → ID diambil dari parameter/path,
kamera berhenti saat kode diterima / modal ditutup / tab disembunyikan, beberapa kode dalam satu bingkai → pengguna memilih.

Hasil uji (gambar fixture di `tests/fixtures/barcodes`, jalur ZXing karena Chromium Linux tanpa BarcodeDetector):

| Format | Tegak | Diputar 90° |
|---|---|---|
| QR (2 stiker miring dalam 1 foto) | kedua kode terdeteksi → pilih | — |
| QR berisi URL | ✓ (ID diambil dari path) | — |
| Code 128, Code 39, EAN-13, EAN-8, UPC-A, ITF, Codabar | ✓ | ✓ |
| Data Matrix, Aztec, PDF417 | ✓ | ✓ |
| **Code 93, UPC-E** | ✗ ZXing-js | ✗ ZXing-js |
| Gambar tanpa kode | pesan "tidak dikenali" | — |

Kamera langsung (kamera palsu Chromium memutar video dari foto): 2 QR → pilihan 2 kode; Code 128 diputar ✓; EAN-13 ✓;
stream mati setelah terbaca dan saat modal ditutup.

**Keterbatasan jujur:** Code 93 & UPC-E hanya terbaca di browser yang punya BarcodeDetector (Chrome Android/macOS/ChromeOS).
Reader ZXing-js untuk keduanya gagal pada gambar valid **dan** bila diaktifkan menghentikan pembacaan format 1D lain di
frame yang sama, jadi sengaja dimatikan. Membaca file foto tanpa kode butuh ±5 detik di laptop uji (mencoba banyak potongan).

## E. File yang diubah / dibuat (Revisi 2)
- **Baru:** `src/components/barcode.ts`, `tests/e2e/*.cjs` (7 suite + runner), `tests/fixtures/barcodes/*.jpg` (27 gambar).
- **Diubah:** `LoginView.tsx`, `VerificationBar.tsx`, `Shell.tsx`, `modals.tsx`, `ui.tsx`, `charts.tsx`, `ctx.ts`,
  `AppProvider.tsx`, `camera.ts` (pemindai QR lama dipindah ke `barcode.ts`), `pages/DashboardPage.tsx`,
  `pages/NotifikasiPage.tsx`, `pages/RegistrationPage.tsx`, `lib/shared.ts`, `app/api/auth/login/route.ts`,
  `middleware.ts`, `app/layout.tsx`, `app/globals.css` (blok "v26"), `next.config.mjs`, `eslint.config.mjs`,
  `package.json` (+`@zxing/library`, +`eslint`/`eslint-config-next`/`@eslint/eslintrc`, skrip `lint` & `test:browser`),
  `tests/verification.test.ts` (lint), README, SECURITY, DEPLOYMENT.
- **Dihapus:** `tests/browser-login.cjs` (diganti `tests/e2e/`).
- **Database:** tidak ada perubahan tabel/kolom/data. Tidak ada layanan API eksternal baru. Tidak ada secret di frontend.

## F. Checklist
| Item | Status |
|---|---|
| QR kurir dihapus, alur handover jalan | ✅ diuji |
| Tombol Handover konsisten + state | ✅ diuji 3 ukuran × 3 tampilan |
| Deskripsi login ringkas | ✅ |
| Pemindai multi-format + error handling + stop kamera | ✅ 11 format (+2 via BarcodeDetector, ✗ di ZXing) |
| 0 error konsol (dev & produksi) | ✅ |
| Grafik interaktif, data nyata, empty state | ✅ diuji 3 ukuran |
| Ukuran KUJANG ID | ✅ |
| Layar per penyedia, autentikasi asli | ✅ (bukan SSO, lihat A.2) |
| Badge kiri bawah | ✅ akar masalah = CSP dev |
| Header keamanan & cookie | ✅ lokal · ⏳ **Grade A production belum diuji** |
| Redirect HTTP→HTTPS | ⏳ hanya bisa dicek di production |
| Pop-up pill, palet lembut, dropdown notifikasi | ✅ diuji |
| `npm run lint` / `npm run build` | ✅ 0/0 · sukses |

## G. Yang perlu Anda lakukan
1. Deploy, lalu jalankan DEPLOYMENT.md §4 (smoke test) dan §5 (securityheaders.com + redirect HTTP + cookie Secure).
   Kirim hasilnya bila ingin saya analisis.
2. Uji pemindai dengan **foto stiker asli** dan di perangkat kurir/admin yang sebenarnya (Windows Chrome = jalur ZXing).
3. Putuskan soal QR kurir (A.1) dan teks login penyedia (A.2).
4. Tetap berlaku dari Revisi 1: ganti password `demo123`, isi `AUTH_SECRET`, matikan `SHOW_DEMO_LOGIN`/`ALLOW_RESET`
   di Production, pasang rate limit Vercel Firewall untuk `/api/auth/*`.

---

# (Arsip) Revisi 1 — Verifikasi Internal, UI Login, Security Headers, Dashboard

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
| `test-screenshots/revisi-1/*` | Screenshot hasil uji + log build + output tes. |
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

- Project (dengan ESLint + type-check): **sukses**, 0 error, 2 warning lama (variabel tidak terpakai `setCap`, `Badge` — di luar scope). Log: `test-screenshots/revisi-1/build-output.txt`.
- Instalasi bersih `npm ci` (setara Vercel): **sukses**. Log: `test-screenshots/revisi-1/build-output-npm-ci-bersih.txt`.
- Route baru `/api/auth/code` muncul; route `/api/telegram/*` sudah tidak ada.

## 7. Hasil pengujian

**Tes unit** (`npm run test:verification`) — 13/13 PASS: 6 digit numerik; tetap sama dalam 60 detik; berganti di detik 60;
`expiresAt` tepat; nomor aktif diterima; nomor lama ditolak (`expired_code`); nomor 2 jendela lalu ditolak; challenge
berakhir di 5 menit; nonce berbeda → nomor berbeda; 20.000 jendela tanpa nomor berurutan yang sama; distribusi acak;
input tidak valid ditolak. Output: `test-screenshots/revisi-1/unit-test-output.txt`.

**Tes API (curl)**: tanpa login → 410; login → challenge; nomor sama dalam satu jendela; salah → "Percobaan 1 dari 3";
benar → sesi; ulang setelah sukses → 410; POST lintas situs → 403; header `/api/*` berisi CSP ketat + `no-store`.

**Tes browser** (Chromium, build produksi) — 46/46 PASS (`test-screenshots/revisi-1/browser-test-output.txt`):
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
