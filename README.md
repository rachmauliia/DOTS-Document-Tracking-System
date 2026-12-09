# DOTS — Document Tracking System (Next.js + PostgreSQL)

Versi Next.js (App Router) dari prototipe **DOTS v34**. Tampilan, alur, dan teks mengikuti prototipe
(CSS disalin apa adanya ke `src/app/globals.css`). Perbedaan utama:

- Data disimpan di **PostgreSQL** (bukan localStorage).
- **Tidak ada lagi pemilih peran di Dashboard.** Peran (Admin / Kurir / Penerima) ditentukan oleh akun yang login.
- Login nyata: username + password (bcrypt) → OTP **Supabase Auth** yang dikirim lewat bot Telegram **@DOTS_Verification_Bot** (Send SMS Hook → Edge Function) → sesi **Supabase Auth** (cookie `HttpOnly`). Tidak ada lagi OTP demo `123456`.
- Akun Telegram ditautkan sekali dengan kode sekali pakai (`/link KODE`) + verifikasi nomor HP Telegram.
- Security headers (CSP nonce, HSTS, X-Frame-Options, dll.) dan hardening backend — lihat **[SECURITY.md](SECURITY.md)**.
- Hak akses divalidasi di **server** (kurir hanya melihat tugasnya, penerima hanya dokumennya, dst).

---

## Catatan akun dummy (Admin, Kurir, Penerima)

Semua akun: **password `demo123`** (data seed). OTP selalu lewat Telegram; isi dulu nomor HP asli tiap akun (`npm run user:phone`). ⚠️ **Ganti password semua akun sebelum dipakai publik** (`npm run user:password`). Di halaman login pilih tipe akun (TKO / TKNO) sesuai tabel.

| Peran | Nama | Username | Tipe | Departemen | No. ID Kurir |
|---|---|---|---|---|---|
| **Admin** | Rina Marlina | `rina.marlina` | TKO | Administrasi Korporat | – |
| **Kurir** | Budi Santoso | `budi.santoso` | TKNO | Logistik | KR-001 |
| **Kurir** | Eko Prabowo | `eko.prabowo` | TKO | Logistik | KR-002 |
| **Penerima** | Dewi Lestari | `dewi.lestari` | TKO | Keuangan | – |
| **Penerima** | Agus Prasetyo | `agus.prasetyo` | TKO | SDM | – |
| **Penerima** | Maya Putri | `maya.putri` | TKNO | Hukum | – |
| **Penerima** | Hendra Wijaya | `hendra.wijaya` | TKO | Operasional | – |
| **Penerima** | Siti Aminah | `siti.aminah` | TKO | Teknik | – |
| **Penerima** | Rudi Hartono | `rudi.hartono` | TKO | Keuangan | – |

Catatan: di prototipe hanya 3 penerima yang punya akun; di sini ke-6 karyawan penerima diberi akun agar semua
dokumen dummy bisa dilihat pemiliknya. Kurir baru yang ditambah lewat **Master Kurir** otomatis dibuatkan akun
`kurir.<nomor-id>` (mis. `kurir.kr-003`, tipe TKO) dengan **password awal acak** yang ditampilkan sekali ke Admin.

Data dummy lain (dibuat oleh `npm run db:seed`): 14 dokumen (`DOTS-0101`…`DOTS-0114`) di semua tahap
(terdaftar, dalam perjalanan, gagal diterima, diserahkan, selesai), 5 jenis dokumen, 2 kurir, 6 karyawan,
riwayat, dan notifikasi per pengguna. Waktu dihitung relatif terhadap saat seed dijalankan.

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
   Isi `DATABASE_URL`, variabel Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`) dan Telegram. Penjelasan tiap variabel ada di `.env.example` dan DEPLOYMENT.md.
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
6. **Login:** butuh project Supabase (Auth + Edge Function `send-sms`) dan bot Telegram — ikuti **[DEPLOYMENT.md](DEPLOYMENT.md)**
   (berlaku juga untuk lokal: isi `.env.local` dari `.env.example`). Login pertama menampilkan kode penautan Telegram.
7. **Uji otomatis:** `DATABASE_URL=<db uji sekali pakai> DENO=deno ./tests/run-e2e.sh` (opsional `RUN_BROWSER=1`).
   Memakai PostgreSQL asli, Edge Function asli (Deno), dan mock Supabase Auth/Telegram.
   (Daftar akun demo di halaman login hanya muncul bila `SHOW_DEMO_LOGIN=true`.)

Kamera (scan QR / foto bukti / scan wajah) butuh `localhost` atau HTTPS.
Tombol **Reset Simulation** (hanya Admin) mengembalikan data ke kondisi awal; **default mati**, aktifkan dengan `ALLOW_RESET=true` (jangan di produksi).
Scan QR memakai BarcodeDetector atau jsQR (jalan juga di iPhone/Firefox). Scan wajah memakai MediaPipe yang di-host sendiri
(file wasm disalin otomatis ke `public/mediapipe` saat `npm install`/`npm run build`).

---

## Deploy: Vercel + Supabase + Telegram

Langkah lengkap, urutan, variabel per environment, dan checklist: **[DEPLOYMENT.md](DEPLOYMENT.md)**.
Arsitektur keamanan: **[SECURITY.md](SECURITY.md)**. Hasil audit & uji: **[AUDIT_REPORT.md](AUDIT_REPORT.md)**.

---

## Struktur file

```
dots-nextjs/
├─ db/schema.sql                 Skema PostgreSQL (users, kurirs, jenis_dokumen, employees, documents,
│                                document_history, notifications, qr_stickers)
├─ supabase/migrations/          Migrasi non-destruktif: Telegram link, audit, challenge OTP, rate limit (RLS)
├─ supabase/functions/send-sms/  Edge Function: Supabase Send SMS Hook → Telegram Bot API
├─ tests/                        e2e.mjs · browser-csp.mjs · mock-services.mjs · run-e2e.sh
├─ scripts/telegram-webhook.ts   setWebhook / getWebhookInfo / deleteWebhook
├─ scripts/auth-sync.ts          Sinkronisasi identitas telepon Supabase Auth
├─ scripts/migrate.ts            Menjalankan schema.sql + supabase/migrations
├─ scripts/seed.ts               Mengisi data dummy
├─ docker-compose.yml            PostgreSQL opsional
├─ .env.example
└─ src/
   ├─ middleware.ts              CSP nonce + refresh sesi Supabase + proteksi halaman + CSRF
   ├─ app/
   │  ├─ globals.css             CSS prototipe (tanpa perubahan desain)
   │  ├─ layout.tsx · page.tsx
   │  ├─ login/page.tsx          Login → OTP → KUJANG ID
   │  ├─ (app)/layout.tsx        Shell berlogin (memuat data sesuai peran)
   │  ├─ (app)/dashboard | registration | tracking | handover | history | report | notifikasi
   │  ├─ (app)/master/jenis · master/kurir
   │  └─ api/                    auth/{login,otp,resend,logout,clear} · telegram/{webhook,link,webhook-info}
   │                             · state · docs[/id[/action]]
   │                             · master/[kind][/id] · notifs · reset
   ├─ server/                    db · pgConfig · auth (sesi Supabase) · supabase (klien) · otp (challenge) · linking
   │                             · telegram (Bot API) · telegramBot (perintah) · rateLimit (Postgres) · state · actions · seed
   ├─ lib/                       types · shared (aturan & konstanta) · icons · export (PDF/Excel)
   └─ components/                AppProvider · Shell · LoginView · ui · modals · charts · pages/*
```
