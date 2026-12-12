-- DOTS - skema PostgreSQL
CREATE TABLE IF NOT EXISTS kurirs (
  id    TEXT PRIMARY KEY,            -- Nomor ID kurir, mis. KR-001
  nama  TEXT NOT NULL,
  hp    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS jenis_dokumen (
  id    TEXT PRIMARY KEY,            -- mis. JD-001
  nama  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS employees (  -- data karyawan (sumber pilihan Pengirim internal / Penerima)
  id    SERIAL PRIMARY KEY,
  nama  TEXT NOT NULL UNIQUE,
  dept  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id             TEXT PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  nama           TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('admin','kurir','penerima')),
  status         TEXT NOT NULL CHECK (status IN ('TKO','TKNO')),
  dept           TEXT NOT NULL,
  hp             TEXT NOT NULL DEFAULT '',
  kurir_id       TEXT REFERENCES kurirs(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS qr_stickers (  -- data stiker QR yang sudah dicetak (dipakai saat scan)
  code  TEXT PRIMARY KEY,
  nama  TEXT NOT NULL,
  tipe  TEXT NOT NULL CHECK (tipe IN ('Umum','Rahasia'))
);

CREATE TABLE IF NOT EXISTS documents (
  id           TEXT PRIMARY KEY,     -- DOTS-0001
  nama         TEXT NOT NULL,
  tipe         TEXT NOT NULL CHECK (tipe IN ('Umum','Rahasia')),
  jenis_id     TEXT REFERENCES jenis_dokumen(id),
  pengirim     TEXT NOT NULL,
  penerima     TEXT NOT NULL,
  dept_tujuan  TEXT NOT NULL,
  dept_asal    TEXT NOT NULL DEFAULT 'Administrasi Korporat',
  metode       TEXT NOT NULL DEFAULT 'Manual',
  qr           TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL,        -- Dokumen Didaftarkan | Menunggu Penerimaan | Dalam Perjalanan | Selesai
  stage        TEXT NOT NULL CHECK (stage IN ('reg','tokurir','kurirok','transit','failed','delivered','done')),
  lokasi       TEXT NOT NULL,
  kurir_id     TEXT REFERENCES kurirs(id),
  alasan       TEXT NOT NULL DEFAULT '',
  catatan      TEXT NOT NULL DEFAULT '',
  registered_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  dibuat       TIMESTAMPTZ NOT NULL DEFAULT now(),
  upd          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_stage_idx    ON documents(stage);
CREATE INDEX IF NOT EXISTS documents_kurir_idx    ON documents(kurir_id);
CREATE INDEX IF NOT EXISTS documents_penerima_idx ON documents(penerima);

CREATE TABLE IF NOT EXISTS document_history (
  id      BIGSERIAL PRIMARY KEY,
  doc_id  TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  t       TIMESTAMPTZ NOT NULL DEFAULT now(),
  aksi    TEXT NOT NULL,
  oleh    TEXT NOT NULL,
  peran   TEXT NOT NULL,
  ket     TEXT NOT NULL DEFAULT '',
  foto    TEXT,                      -- bukti foto dokumen (data URL JPEG)
  wajah   TEXT                       -- bukti scan wajah penerima (dokumen Rahasia)
);
CREATE INDEX IF NOT EXISTS document_history_doc_idx ON document_history(doc_id, t);

CREATE TABLE IF NOT EXISTS notifications (
  id       TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doc_id   TEXT REFERENCES documents(id) ON DELETE CASCADE,
  judul    TEXT NOT NULL,
  teks     TEXT NOT NULL,
  t        TIMESTAMPTZ NOT NULL DEFAULT now(),
  read     BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, t DESC);

-- Supabase: tabel di schema "public" otomatis terbuka lewat Data API (REST) Supabase.
-- Aplikasi ini TIDAK memakai Data API (terhubung langsung via DATABASE_URL sebagai user postgres,
-- yang tidak terkena RLS), jadi RLS diaktifkan tanpa policy agar tabel tertutup dari akses publik.
-- Di PostgreSQL lokal perintah ini aman dan tidak berpengaruh pada aplikasi.
ALTER TABLE kurirs           ENABLE ROW LEVEL SECURITY;
ALTER TABLE jenis_dokumen    ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees        ENABLE ROW LEVEL SECURITY;
ALTER TABLE users            ENABLE ROW LEVEL SECURITY;
ALTER TABLE qr_stickers      ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents        ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications    ENABLE ROW LEVEL SECURITY;


-- ═══ Revisi 4: Master Departemen (35 departemen/unit) + relasi pengguna/karyawan → departemen ═══
-- Hanya MENAMBAH (CREATE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / ON CONFLICT DO NOTHING): aman dijalankan ulang,
-- tidak menghapus data. Kolom teks `dept` lama tetap ada (kompatibel); `dept_id` adalah relasi resminya.
CREATE TABLE IF NOT EXISTS departemen (
  id    TEXT PRIMARY KEY,              -- DEP-01 … DEP-35
  kode  TEXT UNIQUE,                   -- singkatan resmi (boleh kosong)
  nama  TEXT NOT NULL UNIQUE
);
INSERT INTO departemen(id, kode, nama) VALUES
  ('DEP-01', 'DPM', 'Dept. Perencanaan & Monitoring'),
  ('DEP-02', 'DPI', 'Dept. Pengawasan Intern'),
  ('DEP-03', 'KOM', 'Dept. Komunikasi Korporat'),
  ('DEP-04', 'TJS', 'Dept. Tanggung Jawab Sosial & Lingkungan'),
  ('DEP-05', 'ADM', 'Dept. Administrasi Korporat'),
  ('DEP-06', NULL, 'Dept. Riset'),
  ('DEP-07', NULL, 'Dept. Sistem Manajemen Terpadu & Inovasi'),
  ('DEP-08', NULL, 'Dept. Pengelolaan Transformasi Bisnis'),
  ('DEP-09', NULL, 'Dept. Pengelolaan Pelanggan'),
  ('DEP-10', 'KIA', 'Dept. Operasi Pabrik I-A'),
  ('DEP-11', 'KIB', 'Dept. Operasi Pabrik I-B'),
  ('DEP-12', 'NPK', 'Dept. Operasi Pabrik NPK & Pengantongan'),
  ('DEP-13', 'DPP', 'Dept. Proses & Pengelolaan Energi'),
  ('DEP-14', 'KLH', 'Dept. Keselamatan, Kesehatan Kerja & Lingkungan Hidup'),
  ('DEP-15', 'INS', 'Dept. Inspeksi Teknik & Keandalan'),
  ('DEP-16', 'LTI', 'Dept. Teknologi Informasi PKC'),
  ('DEP-17', 'REN', 'Dept. Perencanaan & Pengendalian Pemeliharaan'),
  ('DEP-18', 'DOP', 'Dept. Pemeliharaan Mekanik & Sipil Pabrik'),
  ('DEP-19', 'PLI', 'Dept. Pemeliharaan Listrik, Instrumen & Alat Berat'),
  ('DEP-20', 'JPP', 'Dept. Jasa Pelayanan Pabrik'),
  ('DEP-21', NULL, 'Dept. Pengembangan'),
  ('DEP-22', NULL, 'Dept. Portofolio Bisnis'),
  ('DEP-23', NULL, 'Dept. Rancang Bangun'),
  ('DEP-24', NULL, 'Dept. Manajemen & Pengembangan SDM'),
  ('DEP-25', NULL, 'Dept. Operasional SDM'),
  ('DEP-26', 'ANG', 'Dept. Anggaran'),
  ('DEP-27', 'KEU', 'Dept. Keuangan'),
  ('DEP-28', 'AKT', 'Dept. Akuntansi'),
  ('DEP-29', 'MRP', 'Dept. Administrasi Pemasaran & Penjualan'),
  ('DEP-30', NULL, 'Dept. Pelayanan Umum'),
  ('DEP-31', NULL, 'Dept. Pengamanan'),
  ('DEP-32', NULL, 'Dept. Pengadaan Barang & Jasa'),
  ('DEP-33', NULL, 'Dept. Perencanaan, Penerimaan & Pergudangan'),
  ('DEP-34', 'MRK', 'Dept. Manajemen Risiko Korporasi'),
  ('DEP-35', 'TKK', 'Fungsional Tata Kelola & Kepatuhan')
ON CONFLICT (id) DO NOTHING;
ALTER TABLE departemen ENABLE ROW LEVEL SECURITY;

ALTER TABLE users     ADD COLUMN IF NOT EXISTS dept_id TEXT REFERENCES departemen(id) ON DELETE RESTRICT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS dept_id TEXT REFERENCES departemen(id) ON DELETE RESTRICT;

-- Isi dept_id untuk data lama yang namanya cocok (mis. "Administrasi Korporat" → DEP-05). Yang tidak cocok dibiarkan NULL.
UPDATE users u SET dept_id = d.id FROM departemen d
 WHERE u.dept_id IS NULL AND lower(u.dept) IN (lower(d.nama), lower(regexp_replace(d.nama, '^(Dept\. |Fungsional )', '')), lower(coalesce(d.kode, '#')),
       lower(d.nama || coalesce(' (' || d.kode || ')', '')));
UPDATE employees e SET dept_id = d.id FROM departemen d
 WHERE e.dept_id IS NULL AND lower(e.dept) IN (lower(d.nama), lower(regexp_replace(d.nama, '^(Dept\. |Fungsional )', '')), lower(coalesce(d.kode, '#')),
       lower(d.nama || coalesce(' (' || d.kode || ')', '')));

-- KEAMANAN PERAN: peran ADMIN hanya untuk pengguna Dept. Administrasi Korporat (DEP-05). Ditegakkan DATABASE,
-- jadi tidak bisa dilewati dari frontend/API. Hanya berlaku saat INSERT atau saat role/dept_id diubah
-- (data lama tidak terkunci, mis. ganti password tetap bisa).
CREATE OR REPLACE FUNCTION dots_admin_hanya_adm() RETURNS trigger AS $$
BEGIN
  IF NEW.role = 'admin' AND NEW.dept_id IS DISTINCT FROM 'DEP-05' THEN
    RAISE EXCEPTION 'Peran admin hanya untuk pengguna Dept. Administrasi Korporat (ADM).';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS users_admin_hanya_adm ON users;
CREATE TRIGGER users_admin_hanya_adm BEFORE INSERT OR UPDATE OF role, dept_id ON users
  FOR EACH ROW EXECUTE FUNCTION dots_admin_hanya_adm();
