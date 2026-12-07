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
