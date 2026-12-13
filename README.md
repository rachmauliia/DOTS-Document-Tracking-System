# DOTS — Document Tracking System (Next.js + PostgreSQL)

Versi Next.js (App Router) dari prototipe **DOTS v34**. Tampilan, alur, dan teks mengikuti prototipe
(CSS disalin apa adanya ke `src/app/globals.css`). Perbedaan utama:

- Data disimpan di **PostgreSQL** (bukan localStorage).
- **Tidak ada lagi pemilih peran di Dashboard.** Peran (Admin / Kurir / Penerima) ditentukan oleh akun yang login.
- Login nyata: username + password (bcrypt) → **nomor verifikasi internal** 6 digit (tampil di pop-up bar, berganti tiap 60 detik, divalidasi di server) → sesi cookie `httpOnly` (JWT). Tidak memakai Telegram / layanan pesan eksternal.
- Security headers (CSP nonce, HSTS, X-Frame-Options, dll.) dan hardening backend — lihat **[SECURITY.md](SECURITY.md)**.
- Hak akses divalidasi di **server** (kurir hanya melihat tugasnya, penerima hanya dokumennya, dst).

---

## Catatan akun dummy (Admin, User · Kurir, User · Penerima)

Semua akun: **password `demo123`**; nomor verifikasi tampil di pop-up bar halaman login. ⚠️ **Ganti password semua
akun sebelum dipakai publik** (`npm run user:password`). Semua nama, username dan nomor HP di bawah **fiktif**
(nomor HP disamarkan, bukan nomor pribadi siapa pun).

**Login:** pilih tipe akun. **TKO** → form *Username TKO* + Password (atau salah satu tombol *Sign in with …*
ESS/MSS/SAP, PISMART/Identik, DOF, DEMPLON — tombol tersebut memverifikasi ke database DOTS, bukan SSO ke sistem
itu). **TKNO** → form *Username TKNO* + Password. Akun TKO tidak bisa masuk lewat tab TKNO dan sebaliknya.

### Aturan peran (divalidasi di server & database)
- **ADMIN** hanya untuk pengguna **Dept. Administrasi Korporat (ADM, `DEP-05`)**. Aturan ini dijaga oleh *trigger*
  database `users_admin_hanya_adm` (lihat `db/schema.sql`): `INSERT`/`UPDATE` yang memberi role `admin` kepada
  pengguna di luar `DEP-05` **ditolak oleh PostgreSQL**, apa pun yang dikirim frontend. Tidak ada endpoint API yang
  bisa mengubah role pengguna; penetapan Admin baru hanya lewat SQL oleh pengelola database.
- Departemen lain = **USER** dengan fungsi **Kurir** atau **Penerima** sesuai penugasan. Di database tetap disimpan
  sebagai `kurir`/`penerima` (tidak ada perubahan constraint), ditampilkan sebagai "User · Kurir" / "User · Penerima".
- Kurir tidak boleh dari departemen ADM (ditolak API `POST/PATCH /api/master/kurir`).

### Departemen (dari database)
Daftar departemen (35 data, `DEP-01`…`DEP-35`) **tersimpan di tabel `departemen`** dan diisi oleh migrasi
`db/schema.sql`. Tidak ada lagi menu *Master Data → Departemen* (sejak revisi 5) dan tidak ada daftar departemen
statis di kode aplikasi: semua dropdown (Departemen Tujuan di Registrasi, departemen kurir di Master Kurir) dan profil
pengguna membaca tabel ini. Relasi: `users.dept_id` dan `employees.dept_id` → `departemen.id` (FK, `ON DELETE RESTRICT`,
sehingga departemen yang dipakai tidak bisa terhapus). Mengubah daftar departemen dilakukan pengelola database lewat SQL.
Struktur direktorat/kompartemen belum ada di sistem.

### Akun demo — 47 akun, minimal 1 per departemen (password semua: `demo123`)
| No | Peran | Nama | Username | Tipe | Departemen | No. ID Kurir |
|---|---|---|---|---|---|---|
| 1 | Admin | Rina Marlina | `rina.marlina` | TKO | Dept. Administrasi Korporat (ADM) | – |
| 2 | Admin | Yusuf Hidayat | `yusuf.hidayat` | TKNO | Dept. Administrasi Korporat (ADM) | – |
| 3 | User · Kurir | Fajar Nugroho | `fajar.nugroho` | TKNO | Dept. Jasa Pelayanan Pabrik (JPP) | KR-003 |
| 4 | User · Kurir | Budi Santoso | `budi.santoso` | TKNO | Dept. Pelayanan Umum | KR-001 |
| 5 | User · Kurir | Eko Prabowo | `eko.prabowo` | TKO | Dept. Pelayanan Umum | KR-002 |
| 6 | User · Penerima | Andi Saputra | `andi.saputra` | TKO | Dept. Perencanaan & Monitoring (DPM) | – |
| 7 | User · Penerima | Reza Pahlevi | `reza.pahlevi` | TKO | Dept. Perencanaan & Monitoring (DPM) | – |
| 8 | User · Penerima | Rudi Hartono | `rudi.hartono` | TKO | Dept. Pengawasan Intern (DPI) | – |
| 9 | User · Penerima | Lestari Wulandari | `lestari.wulandari` | TKO | Dept. Komunikasi Korporat (KOM) | – |
| 10 | User · Penerima | Bayu Firmansyah | `bayu.firmansyah` | TKO | Dept. Tanggung Jawab Sosial & Lingkungan (TJS) | – |
| 11 | User · Penerima | Nur Aisyah | `nur.aisyah` | TKO | Dept. Riset | – |
| 12 | User · Penerima | Dimas Pratama | `dimas.pratama` | TKO | Dept. Sistem Manajemen Terpadu & Inovasi | – |
| 13 | User · Penerima | Ratna Sari | `ratna.sari` | TKO | Dept. Pengelolaan Transformasi Bisnis | – |
| 14 | User · Penerima | Ilham Maulana | `ilham.maulana` | TKNO | Dept. Pengelolaan Pelanggan | – |
| 15 | User · Penerima | Hendra Wijaya | `hendra.wijaya` | TKO | Dept. Operasi Pabrik I-A (KIA) | – |
| 16 | User · Penerima | Irfan Hakim | `irfan.hakim` | TKO | Dept. Operasi Pabrik I-A (KIA) | – |
| 17 | User · Penerima | Taufik Hidayat | `taufik.hidayat` | TKO | Dept. Operasi Pabrik I-B (KIB) | – |
| 18 | User · Penerima | Wahyu Setiawan | `wahyu.setiawan` | TKNO | Dept. Operasi Pabrik NPK & Pengantongan (NPK) | – |
| 19 | User · Penerima | Fitri Handayani | `fitri.handayani` | TKO | Dept. Proses & Pengelolaan Energi (DPP) | – |
| 20 | User · Penerima | Wulan Safitri | `wulan.safitri` | TKNO | Dept. Proses & Pengelolaan Energi (DPP) | – |
| 21 | User · Penerima | Fauzan Akbar | `fauzan.akbar` | TKNO | Dept. Keselamatan, Kesehatan Kerja & Lingkungan Hidup (KLH) | – |
| 22 | User · Penerima | Siti Aminah | `siti.aminah` | TKO | Dept. Keselamatan, Kesehatan Kerja & Lingkungan Hidup (KLH) | – |
| 23 | User · Penerima | Arief Rahman | `arief.rahman` | TKO | Dept. Inspeksi Teknik & Keandalan (INS) | – |
| 24 | User · Penerima | Galih Permana | `galih.permana` | TKO | Dept. Teknologi Informasi PKC (LTI) | – |
| 25 | User · Penerima | Yogi Kurniawan | `yogi.kurniawan` | TKO | Dept. Perencanaan & Pengendalian Pemeliharaan (REN) | – |
| 26 | User · Penerima | Asep Sunarya | `asep.sunarya` | TKNO | Dept. Pemeliharaan Mekanik & Sipil Pabrik (DOP) | – |
| 27 | User · Penerima | Dedi Supriadi | `dedi.supriadi` | TKO | Dept. Pemeliharaan Listrik, Instrumen & Alat Berat (PLI) | – |
| 28 | User · Penerima | Rizki Ramadhan | `rizki.ramadhan` | TKNO | Dept. Jasa Pelayanan Pabrik (JPP) | – |
| 29 | User · Penerima | Melati Kusuma | `melati.kusuma` | TKO | Dept. Pengembangan | – |
| 30 | User · Penerima | Gilang Saputra | `gilang.saputra` | TKO | Dept. Portofolio Bisnis | – |
| 31 | User · Penerima | Hana Pertiwi | `hana.pertiwi` | TKO | Dept. Rancang Bangun | – |
| 32 | User · Penerima | Agus Prasetyo | `agus.prasetyo` | TKO | Dept. Manajemen & Pengembangan SDM | – |
| 33 | User · Penerima | Anisa Rahmawati | `anisa.rahmawati` | TKO | Dept. Manajemen & Pengembangan SDM | – |
| 34 | User · Penerima | Indah Permatasari | `indah.permatasari` | TKO | Dept. Operasional SDM | – |
| 35 | User · Penerima | Sri Rahayu | `sri.rahayu` | TKO | Dept. Anggaran (ANG) | – |
| 36 | User · Penerima | Citra Maharani | `citra.maharani` | TKO | Dept. Keuangan (KEU) | – |
| 37 | User · Penerima | Dewi Lestari | `dewi.lestari` | TKO | Dept. Keuangan (KEU) | – |
| 38 | User · Penerima | Rahmat Hidayat | `rahmat.hidayat` | TKO | Dept. Akuntansi (AKT) | – |
| 39 | User · Penerima | Putri Anggraini | `putri.anggraini` | TKO | Dept. Administrasi Pemasaran & Penjualan (MRP) | – |
| 40 | User · Penerima | Sinta Dewi | `sinta.dewi` | TKO | Dept. Pelayanan Umum | – |
| 41 | User · Penerima | Yanti Susanti | `yanti.susanti` | TKNO | Dept. Pelayanan Umum | – |
| 42 | User · Penerima | Joko Susilo | `joko.susilo` | TKNO | Dept. Pengamanan | – |
| 43 | User · Penerima | Teguh Wibowo | `teguh.wibowo` | TKO | Dept. Pengadaan Barang & Jasa | – |
| 44 | User · Penerima | Nanda Oktaviani | `nanda.oktaviani` | TKO | Dept. Perencanaan, Penerimaan & Pergudangan | – |
| 45 | User · Penerima | Bambang Kurniawan | `bambang.kurniawan` | TKO | Dept. Manajemen Risiko Korporasi (MRK) | – |
| 46 | User · Penerima | Hadi Kusnadi | `hadi.kusnadi` | TKNO | Fungsional Tata Kelola & Kepatuhan (TKK) | – |
| 47 | User · Penerima | Maya Putri | `maya.putri` | TKNO | Fungsional Tata Kelola & Kepatuhan (TKK) | – |

Password disimpan sebagai **hash bcrypt** (tidak ada plaintext di database). Delapan departemen punya dua pengguna
(DPM, DPP, KEU, KLH, Pelayanan Umum, TKK, dll.) agar pengujian lebih realistis.

**Dua cara mengisi akun dummy:**
| Perintah | Yang terjadi | Aman diulang? |
|---|---|---|
| `npm run db:seed:users` | Hanya **menambah** akun dummy yang belum ada (`ON CONFLICT DO NOTHING`); tidak menghapus/menimpa data apa pun | ✅ Ya, tidak membuat duplikat |
| `npm run db:seed` | **Mengosongkan** dokumen, pengguna, riwayat, notifikasi lalu mengisi ulang semua data demo | ✅ Hasil sama, tapi data lama hilang |

Setiap departemen non-ADM punya minimal satu penerima, sehingga dokumen dummy bisa diuji ke departemen mana pun.
Kurir baru yang ditambah lewat **Master Kurir** (wajib memilih departemen) otomatis dibuatkan akun
`kurir.<nomor-id>` (tipe TKO) dengan **password awal acak** yang ditampilkan sekali ke Admin.

Data dummy lain: 24 dokumen (`DOTS-0101`…`DOTS-0124`) di semua tahap, 5 jenis dokumen, 3 kurir, riwayat dan
notifikasi per pengguna. ⚠️ **`npm run db:seed` MENGHAPUS (TRUNCATE) data dokumen, pengguna dan riwayat** lalu mengisi
data dummy. Jangan jalankan ke database production yang berisi data asli; data dummy dan data asli tidak boleh
dicampur.

### Hak akses per peran
| | Admin | Kurir | Penerima |
|---|---|---|---|
| Menu | Dashboard, Registration, Tracking, Handover, History, Report, Jenis Dokumen, Kurir | Dashboard, Tracking, Handover, History | Dashboard, Tracking, Handover, History |
| Data terlihat | Semua dokumen | Dokumen yang ditugaskan kepadanya | Dokumen yang ditujukan kepadanya |
| Aksi | Daftarkan/ubah/hapus dokumen (sebelum dikirim), kirim ke kurir, master data, reset simulasi | Catat penyerahan (foto; + scan wajah terdeteksi untuk Rahasia; + verifikasi QR), catat kendala | Konfirmasi penerimaan |

Alur: **Admin daftarkan → Admin kirim ke kurir → Kurir serahkan ke penerima (bukti) → Penerima konfirmasi → Selesai.**

---

## Cara menjalankan (How to use)

**Prasyarat:** Node.js 20+ dan PostgreSQL 14+ (atau Docker).

1. **Masuk ke folder proyek & pasang dependensi**
   ```bash
   cd dots-nextjs
   npm install
   ```
2. **Siapkan PostgreSQL** (pilih salah satu)
   - *Docker (paling mudah):* `docker compose up -d`  (membuat database `dots`, user/password `postgres`)
   - *PostgreSQL lokal:* buat database, mis. `createdb dots`
3. **Atur environment**
   ```bash
   cp .env.example .env
   ```
   Sesuaikan `DATABASE_URL` (mis. `postgresql://postgres:postgres@localhost:5432/dots`) dan ganti `AUTH_SECRET`
   dengan string acak (`openssl rand -hex 32`).
4. **Buat tabel + isi data dummy**
   ```bash
   npm run db:setup
   ```
   (atau terpisah: `npm run db:migrate` lalu `npm run db:seed`; seed bisa diulang kapan saja untuk mengosongkan & mengisi ulang)
5. **Jalankan**
   ```bash
   npm run dev          # mode pengembangan  → http://localhost:3000
   # produksi:
   npm run build && npm start
   ```
6. **Login:** buka http://localhost:3000 → pilih tipe akun: **TKO** → klik salah satu tombol *Sign in with …*; **TKNO** → isi
   form *Username TKNO* & password. Password `demo123` → ketik nomor 6 digit yang tampil di pop-up (berganti tiap 60 detik). Untuk mencoba tiap peran, logout lalu login dengan akun lain.
   (Daftar akun demo di halaman login hanya muncul bila `SHOW_DEMO_LOGIN=true`.)

Kamera (scan barcode / foto bukti / scan wajah) butuh `localhost` atau HTTPS.
Tombol **Reset Simulation** (hanya Admin) mengembalikan data ke kondisi awal; **default mati**, aktifkan dengan `ALLOW_RESET=true` (jangan di produksi).
Pemindai barcode (hanya di Registrasi) memakai BarcodeDetector bawaan lalu zxing-cpp (WebAssembly, di-host sendiri):
QR, Data Matrix, Aztec, PDF417, Code 128/39/93, EAN-13/8, UPC-A/E, ITF, Codabar (teruji), plus format lain zxing-cpp.
Scan wajah memakai MediaPipe yang di-host sendiri. File wasm keduanya disalin otomatis ke `public/mediapipe` dan
`public/zxing` saat `npm install`/`npm run build`.

---

## Deploy: Vercel + Supabase

1. Supabase → New project (region **Southeast Asia (Singapore)**), simpan password database.
2. Supabase → tombol **Connect** → salin dua URI:
   - **Session pooler** (port `5432`) → untuk `npm run db:setup` dari laptop.
   - **Transaction pooler** (port `6543`) → untuk Vercel.
3. Di laptop: isi `.env` → `DATABASE_URL=<session pooler>` → `npm run db:setup`.
4. Vercel → Project → Settings → Environment Variables:
   `DATABASE_URL=<transaction pooler>`, `AUTH_SECRET=<acak, wajib ≥32 karakter>` (juga menjadi dasar kunci nomor verifikasi).
   Jangan set `SHOW_DEMO_LOGIN=true` / `ALLOW_RESET=true` di Production. Lihat `.env.example`.
5. Vercel → Deployments → **Redeploy** (env baru hanya terbaca setelah deploy ulang).
6. Variabel `TELEGRAM_*`, `TELEGRAM_GATEWAY_TOKEN` dan `OTP_DEMO_CODE` tidak dipakai lagi dan boleh dihapus dari Vercel.

SSL diatur otomatis oleh `src/server/pgConfig.ts` (tanpa SSL untuk localhost, SSL untuk host lain),
jadi tidak perlu menambahkan `?sslmode=...` ke URL.

---

## Struktur file

```
dots-nextjs/
├─ db/schema.sql                 Skema PostgreSQL (users, kurirs, jenis_dokumen, employees, documents,
│                                document_history, notifications, qr_stickers)
├─ scripts/migrate.ts            Menjalankan schema.sql
├─ scripts/seed.ts               Mengisi data dummy
├─ docker-compose.yml            PostgreSQL opsional
├─ .env.example
└─ src/
   ├─ middleware.ts              Proteksi login + halaman khusus Admin
   ├─ app/
   │  ├─ globals.css             CSS (blok v26 = revisi QA: palet lembut, pop-up, notifikasi, grafik, pemindai)
   │  ├─ layout.tsx · page.tsx
   │  ├─ login/page.tsx          KUJANG ID: Sign in / layar penyedia → nomor verifikasi
   │  ├─ (app)/layout.tsx        Shell berlogin (memuat data sesuai peran)
   │  ├─ (app)/dashboard | registration | tracking | handover | history | report | notifikasi
   │  ├─ (app)/master/jenis · master/kurir
   │  └─ api/                    auth/{login,otp,resend,logout,clear} · state · docs[/id[/action]]
   │                             · master/[kind][/id] · notifs · reset
   ├─ server/                    verification.ts (nomor verifikasi) · rateLimit.ts · db.ts · pgConfig.ts (SSL/pool) · auth.ts · state.ts · actions.ts (aturan alur) · seed.ts
   ├─ lib/                       types · shared (aturan & konstanta) · icons · export (PDF/Excel)
   └─ components/                AppProvider · Shell (dropdown notifikasi) · LoginView · VerificationBar (pop-up)
                                 · barcode.ts (pemindai) · camera.ts (wajah) · ui · modals · charts (grafik interaktif) · pages/*
tests/                           verification.test.ts (unit) · e2e/*.cjs (Playwright) · fixtures/barcodes/*.jpg
```
