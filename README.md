# DOTS — Document Tracking System (Next.js + PostgreSQL)

Versi Next.js (App Router) dari prototipe **DOTS v34**. Tampilan, alur, dan teks mengikuti prototipe
(CSS disalin apa adanya ke `src/app/globals.css`). Perbedaan utama:

- Data disimpan di **PostgreSQL** (bukan localStorage).
- **Tidak ada lagi pemilih peran di Dashboard.** Peran (Admin / Kurir / Penerima) ditentukan oleh akun yang login.
- Login nyata: username + password (bcrypt) → OTP (simulasi `123456`) → sesi cookie `httpOnly` (JWT).
- Hak akses divalidasi di **server** (kurir hanya melihat tugasnya, penerima hanya dokumennya, dst).

---

## Catatan akun dummy (Admin, Kurir, Penerima)

Semua akun: **password `demo123`**, **OTP `123456`**. Di halaman login pilih tipe akun (TKO / TKNO) sesuai tabel.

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
`kurir.<nomor-id>` (mis. `kurir.kr-003`, tipe TKO, password awal `demo123`).

Data dummy lain (dibuat oleh `npm run db:seed`): 14 dokumen (`DOTS-0101`…`DOTS-0114`) di semua tahap
(terdaftar, dalam perjalanan, gagal diterima, diserahkan, selesai), 5 jenis dokumen, 2 kurir, 6 karyawan,
riwayat, dan notifikasi per pengguna. Waktu dihitung relatif terhadap saat seed dijalankan.

### Hak akses per peran
| | Admin | Kurir | Penerima |
|---|---|---|---|
| Menu | Dashboard, Registration, Tracking, Handover, History, Report, Jenis Dokumen, Kurir | Dashboard, Tracking, Handover, History | Dashboard, Tracking, Handover, History |
| Data terlihat | Semua dokumen | Dokumen yang ditugaskan kepadanya | Dokumen yang ditujukan kepadanya |
| Aksi | Daftarkan/ubah/hapus dokumen (sebelum dikirim), kirim ke kurir, master data, reset simulasi | Catat penyerahan (foto; + scan wajah untuk Rahasia), catat kendala | Konfirmasi penerimaan |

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
6. **Login:** buka http://localhost:3000 → pilih tipe akun → isi username dari tabel di atas, password `demo123`
   → masukkan OTP `123456`. Untuk mencoba tiap peran, logout lalu login dengan akun lain.

Kamera (scan QR / foto bukti / scan wajah) butuh `localhost` atau HTTPS.
Tombol **Reset Simulation** (hanya Admin) mengembalikan data ke kondisi awal; matikan dengan `ALLOW_RESET=false`.

---

## Deploy: Vercel + Supabase

1. Supabase → New project (region **Southeast Asia (Singapore)**), simpan password database.
2. Supabase → tombol **Connect** → salin dua URI:
   - **Session pooler** (port `5432`) → untuk `npm run db:setup` dari laptop.
   - **Transaction pooler** (port `6543`) → untuk Vercel.
3. Di laptop: isi `.env` → `DATABASE_URL=<session pooler>` → `npm run db:setup`.
4. Vercel → Project → Settings → Environment Variables:
   `DATABASE_URL=<transaction pooler>`, `AUTH_SECRET=<acak>`, `COOKIE_SECURE=true`,
   `OTP_DEMO_CODE`, `SHOW_DEMO_LOGIN`, `ALLOW_RESET`.
5. Vercel → Deployments → **Redeploy** (env baru hanya terbaca setelah deploy ulang).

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
   │  ├─ globals.css             CSS prototipe (tanpa perubahan desain)
   │  ├─ layout.tsx · page.tsx
   │  ├─ login/page.tsx          Login → OTP → KUJANG ID
   │  ├─ (app)/layout.tsx        Shell berlogin (memuat data sesuai peran)
   │  ├─ (app)/dashboard | registration | tracking | handover | history | report | notifikasi
   │  ├─ (app)/master/jenis · master/kurir
   │  └─ api/                    auth/{login,otp,resend,logout,clear} · state · docs[/id[/action]]
   │                             · master/[kind][/id] · notifs · reset
   ├─ server/                    db.ts · pgConfig.ts (SSL/pool) · auth.ts · state.ts · actions.ts (aturan alur) · seed.ts
   ├─ lib/                       types · shared (aturan & konstanta) · icons · export (PDF/Excel)
   └─ components/                AppProvider · Shell · LoginView · ui · modals · charts · pages/*
```
