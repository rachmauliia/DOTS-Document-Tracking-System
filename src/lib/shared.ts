/* Konstanta & logika yang dipakai bersama oleh browser dan server. */
import type { Doc, Me } from './types';

export const DEMO_PASSWORD = 'demo123';
export const STEPS = ['Terdaftar', 'Diambil kurir', 'Diserahkan', 'Diterima'];
export const SI = ['registration', 'truck', 'handover', 'check'];
export const STAGE_IDX: Record<string, number> = { reg: 0, tokurir: 1, kurirok: 1, transit: 2, failed: 2, delivered: 3, done: 4 };
export const PCT: Record<string, number> = { reg: 25, transit: 50, failed: 50, delivered: 75, done: 100 };
export const stCls: Record<string, string> = { 'Dokumen Didaftarkan': 'gray', 'Menunggu Penerimaan': 'warn', 'Dalam Perjalanan': 'prog', 'Selesai': 'ok' };
export const TIPE_OPT = ['Umum', 'Rahasia'];
export const TC: Record<string, string> = { Umum: 'gray', Rahasia: 'red' };
export const RL: Record<string, string> = { admin: 'Admin', kurir: 'User · Kurir', penerima: 'User · Penerima' };

/** btn: label tombol aksi (ringkas & seragam panjangnya), t: judul modal, ic: ikon, v: varian tombol. */
export const ACT: Record<string, { btn: string; t: string; d: string; ic: string; v: 'pri' | 'warn' }> = {
  pickup: { btn: 'Pilih Kurir & Kirim', t: 'Kirim ke Kurir', d: 'Kurir akan diminta konfirmasi.', ic: 'truck', v: 'pri' },
  deliver: { btn: 'Catat Diserahkan', t: 'Catat Penyerahan ke Penerima', d: '', ic: 'check', v: 'pri' },
  issue: { btn: 'Catat Belum Diterima', t: 'Catat Dokumen Belum Diterima', d: '', ic: 'alert', v: 'warn' },
  confirm: { btn: 'Konfirmasi Diterima', t: 'Konfirmasi Penerimaan', d: 'Pastikan dokumen sudah di tangan Anda. Status jadi Selesai.', ic: 'check', v: 'pri' },
};

export const ALASAN = ['Penerima tidak di tempat', 'Penerima belum bisa menerima', 'Verifikasi penerima tidak dapat dilakukan', 'Unit tujuan tidak ditemukan', 'Lainnya'];

export const isSec = (d: { tipe?: string }) => d.tipe === 'Rahasia';
export const late = (d: Doc) => d.stage !== 'done' && (d.stage === 'failed' || Date.now() - new Date(d.dibuat).getTime() > 4 * 36e5);

type Actor = Pick<Me, 'role' | 'nama' | 'kurirId'>;
/** Hak akses aksi per dokumen (dipakai UI dan divalidasi ulang di server). */
export function canDo(t: string, d: Pick<Doc, 'stage' | 'kurirId' | 'penerima'>, m: Actor): boolean {
  const k = m.role === 'kurir' && !!m.kurirId && d.kurirId === m.kurirId;
  const F = ['transit', 'failed'];
  if (t === 'pickup') return m.role === 'admin' && d.stage === 'reg';
  if (t === 'deliver') return k && F.includes(d.stage);
  if (t === 'issue') return k && [...F, 'delivered'].includes(d.stage);
  if (t === 'confirm') return m.role === 'penerima' && d.stage === 'delivered' && d.penerima === m.nama;
  if (t === 'manage') return m.role === 'admin' && d.stage === 'reg';
  return false;
}
export const needs = (d: Doc, m: Actor) =>
  m.role === 'admin' ? d.stage === 'reg' : m.role === 'kurir' ? canDo('deliver', d, m) : canDo('confirm', d, m);

/** Menentukan ID dokumen. Dipakai UI (validasi cepat) dan server (otoritatif). */
export function resolveId(
  r: { metode: string; qr: string }, docs: { id: string; qr: string }[], nextId: () => string
): { id?: string; qr?: string; err?: string } {
  if (r.metode !== 'QR') return { id: nextId(), qr: '' };
  const q = r.qr.trim().toUpperCase();
  if (!q) return { err: 'Pindai atau ketik kode QR pada stiker.' };
  if (!/^[A-Z0-9][A-Z0-9-]{3,29}$/.test(q)) return { err: 'Kode QR hanya boleh huruf, angka, dan tanda minus (minimal 4 karakter).' };
  if (docs.some(d => d.id === q || d.qr === q)) return { err: 'Kode QR ' + q + ' sudah dipakai dokumen lain.' };
  return { id: /^DOTS-\d{4}$/.test(q) ? q : nextId(), qr: q };
}
export const nextDocId = (ids: string[]) => {
  const n = ids.map(i => /^DOTS-(\d{4})$/.exec(i)).filter(Boolean).map(m => +m![1]);
  return 'DOTS-' + String(Math.max(0, ...n) + 1).padStart(4, '0');
};

/* Jenis aktivitas riwayat */
export const jn = (a: string) => /didaftarkan/.test(a) ? 'reg' : /diambil|pengambilan/i.test(a) ? 'ambil' : /Diserahkan ke/.test(a) ? 'serah' : /Belum/.test(a) ? 'gagal' : /dikonfirmasi/.test(a) ? 'konf' : 'lain';
export const eic = (a: string) => ({ reg: 'registration', ambil: 'truck', serah: 'handover', gagal: 'alert', konf: 'check', lain: 'doc' } as Record<string, string>)[jn(a)];
export const AC: Record<string, string> = { reg: 'gray', ambil: 'prog', serah: 'warn', gagal: 'red', konf: 'ok', lain: 'gray' };
export const HJ_L: Record<string, string> = { reg: 'Registrasi', ambil: 'Pengambilan oleh kurir', serah: 'Penyerahan kepada penerima', gagal: 'Belum berhasil diterima', konf: 'Konfirmasi penerimaan' };
export const HP_L: Record<string, string> = { '': 'Semua tanggal', '1': 'Hari ini', '7': '7 hari terakhir', '30': '30 hari terakhir' };

/* Formatter tanggal (locale Indonesia) */
export const fmt = (t: string | number) => new Date(t).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const fdl = (t: string | number) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
export const hms = (t: string | number) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(/\./g, ':') + ' WIB';
export const rel = (t: string) => { const m = (Date.now() - new Date(t).getTime()) / 6e4; return m < 60 ? Math.max(1, Math.round(m)) + ' menit lalu' : m < 1440 ? Math.round(m / 60) + ' jam lalu' : Math.round(m / 1440) + ' hari lalu'; };
export const mmss = (n: number) => String(Math.floor(Math.max(0, n) / 60)).padStart(2, '0') + ':' + String(Math.max(0, n) % 60).padStart(2, '0');
export const pct = (a: number, b: number) => b ? Math.round(a / b * 100) : 0;
export const evts = (D: Doc[]) => D.flatMap(d => d.hist.map(h => ({ ...h, id: d.id, nama: d.nama }))).sort((a, b) => b.t.localeCompare(a.t));

/* 35 departemen/unit PT Pupuk Kujang: [id, singkatan (boleh kosong), nama]. Sumber yang sama dipakai seed & migrasi (db/schema.sql). */
export const DEPARTEMEN: [string, string, string][] = [
  ['DEP-01', 'DPM', 'Dept. Perencanaan & Monitoring'],
  ['DEP-02', 'DPI', 'Dept. Pengawasan Intern'],
  ['DEP-03', 'KOM', 'Dept. Komunikasi Korporat'],
  ['DEP-04', 'TJS', 'Dept. Tanggung Jawab Sosial & Lingkungan'],
  ['DEP-05', 'ADM', 'Dept. Administrasi Korporat'],
  ['DEP-06', '', 'Dept. Riset'],
  ['DEP-07', '', 'Dept. Sistem Manajemen Terpadu & Inovasi'],
  ['DEP-08', '', 'Dept. Pengelolaan Transformasi Bisnis'],
  ['DEP-09', '', 'Dept. Pengelolaan Pelanggan'],
  ['DEP-10', 'KIA', 'Dept. Operasi Pabrik I-A'],
  ['DEP-11', 'KIB', 'Dept. Operasi Pabrik I-B'],
  ['DEP-12', 'NPK', 'Dept. Operasi Pabrik NPK & Pengantongan'],
  ['DEP-13', 'DPP', 'Dept. Proses & Pengelolaan Energi'],
  ['DEP-14', 'KLH', 'Dept. Keselamatan, Kesehatan Kerja & Lingkungan Hidup'],
  ['DEP-15', 'INS', 'Dept. Inspeksi Teknik & Keandalan'],
  ['DEP-16', 'LTI', 'Dept. Teknologi Informasi PKC'],
  ['DEP-17', 'REN', 'Dept. Perencanaan & Pengendalian Pemeliharaan'],
  ['DEP-18', 'DOP', 'Dept. Pemeliharaan Mekanik & Sipil Pabrik'],
  ['DEP-19', 'PLI', 'Dept. Pemeliharaan Listrik, Instrumen & Alat Berat'],
  ['DEP-20', 'JPP', 'Dept. Jasa Pelayanan Pabrik'],
  ['DEP-21', '', 'Dept. Pengembangan'],
  ['DEP-22', '', 'Dept. Portofolio Bisnis'],
  ['DEP-23', '', 'Dept. Rancang Bangun'],
  ['DEP-24', '', 'Dept. Manajemen & Pengembangan SDM'],
  ['DEP-25', '', 'Dept. Operasional SDM'],
  ['DEP-26', 'ANG', 'Dept. Anggaran'],
  ['DEP-27', 'KEU', 'Dept. Keuangan'],
  ['DEP-28', 'AKT', 'Dept. Akuntansi'],
  ['DEP-29', 'MRP', 'Dept. Administrasi Pemasaran & Penjualan'],
  ['DEP-30', '', 'Dept. Pelayanan Umum'],
  ['DEP-31', '', 'Dept. Pengamanan'],
  ['DEP-32', '', 'Dept. Pengadaan Barang & Jasa'],
  ['DEP-33', '', 'Dept. Perencanaan, Penerimaan & Pergudangan'],
  ['DEP-34', 'MRK', 'Dept. Manajemen Risiko Korporasi'],
  ['DEP-35', 'TKK', 'Fungsional Tata Kelola & Kepatuhan'],
];
export const ADM_DEPT_ID = 'DEP-05'; // Dept. Administrasi Korporat — satu-satunya departemen yang boleh berperan ADMIN
/** Label tampilan departemen, mis. "Dept. Keuangan (KEU)". */
export const deptLabel = (nama: string, kode?: string | null) => (kode ? `${nama} (${kode})` : nama);
export const ADM_LABEL = 'Dept. Administrasi Korporat (ADM)';
/** Peran tampilan: ADM → Admin; departemen lain → User dengan fungsi Kurir/Penerima sesuai penugasan. */
export const roleLabel = (role: string) => (role === 'admin' ? 'Admin' : role === 'kurir' ? 'User · Kurir' : 'User · Penerima');

/* Halaman dan menu per peran */
export const PAGES: Record<string, { href: string; nav: string; title: string; sub: string }> = {
  dashboard: { href: '/dashboard', nav: 'Dashboard', title: 'Dashboard', sub: 'Ringkasan dokumen dan tugas.' },
  registration: { href: '/registration', nav: 'Registration', title: 'Registration Document', sub: 'Input data dokumen.' },
  tracking: { href: '/tracking', nav: 'Tracking', title: 'Tracking', sub: 'Cari dan pantau dokumen.' },
  handover: { href: '/handover', nav: 'Handover', title: 'Handover', sub: 'Catat serah terima dokumen.' },
  history: { href: '/history', nav: 'History', title: 'History', sub: 'Riwayat semua aktivitas.' },
  report: { href: '/report', nav: 'Report', title: 'Report Document', sub: 'Ringkasan dokumen per periode.' },
  mjenis: { href: '/master/jenis', nav: 'Jenis Dokumen', title: 'Master Jenis Dokumen', sub: 'Data master jenis dokumen.' },
  mkurir: { href: '/master/kurir', nav: 'Kurir', title: 'Master Kurir', sub: 'Data master kurir (nama dan nomor ID).' },
  mdept: { href: '/master/departemen', nav: 'Departemen', title: 'Master Departemen', sub: 'Data 35 departemen/unit PT Pupuk Kujang.' },
  notifikasi: { href: '/notifikasi', nav: 'Notifikasi', title: 'Notifikasi', sub: 'Kabar terbaru dokumen.' },
};
export const MENU: Record<string, string[]> = {
  admin: ['dashboard', 'registration', 'tracking', 'handover', 'history', 'report', 'mjenis', 'mkurir', 'mdept'],
  kurir: ['dashboard', 'tracking', 'handover', 'history'],
  penerima: ['dashboard', 'tracking', 'history', 'handover'],
};
export const ADMIN_ONLY_PREFIX = ['/registration', '/report', '/master'];
export const TABS: Record<string, [string, string][]> = {
  admin: [['ambil', 'Kirim ke Kurir'], ['pantau', 'Pantau Pengantaran']],
  kurir: [['antar', 'Antar & Serahkan'], ['kendala', 'Catat Kendala']],
  penerima: [['konfirmasi', 'Konfirmasi Penerimaan']],
};
export const TABF: Record<string, (d: Doc, m: Actor) => boolean> = {
  ambil: d => d.stage === 'reg',
  antar: d => ['transit', 'failed'].includes(d.stage),
  kendala: d => ['transit', 'failed', 'delivered'].includes(d.stage),
  pantau: d => ['transit', 'delivered', 'failed'].includes(d.stage),
  konfirmasi: (d, m) => d.stage === 'delivered' && d.penerima === m.nama,
};

/** Metode masuk karyawan organik (TKO) yang tampil di halaman Kujang ID. Divalidasi juga di server. */
export const LOGIN_PROVIDERS = ['ESS/MSS/SAP', 'PISMART/Identik', 'DOF', 'DEMPLON'] as const;
