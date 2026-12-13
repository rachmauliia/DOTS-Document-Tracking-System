import bcrypt from 'bcryptjs';
import type { PoolClient } from 'pg';
import { ADM_DEPT_ID, DEMO_PASSWORD, deptLabel } from '../lib/shared';

/* ========================= DATA DUMMY =========================
 * Aturan peran: Dept. Administrasi Korporat (ADM) → ADMIN. Departemen lain → USER, dengan fungsi
 * KURIR (ditugaskan mengantar, terhubung Nomor ID kurir) atau PENERIMA (menerima dokumen).
 * Setiap departemen di tabel `departemen` (database) memiliki minimal satu pengguna; beberapa departemen punya dua
 * pengguna agar pengujian lebih realistis. Password semua akun: demo123, disimpan sebagai hash bcrypt.
 * Nama departemen TIDAK ditulis di sini: diambil dari database lewat dept_id.
 * Nomor HP di bawah adalah nomor TERSAMAR fiktif (bukan nomor pribadi siapa pun).
 * ============================================================= */
type SeedUser = { id: string; username: string; nama: string; role: 'admin' | 'kurir' | 'penerima'; status: 'TKO' | 'TKNO'; dept: string; kurir: string | null };
// [username, nama, peran, status, id departemen, nomor ID kurir]
const U: [string, string, SeedUser['role'], SeedUser['status'], string, string | null][] = [
  ['rina.marlina', 'Rina Marlina', 'admin', 'TKO', 'DEP-05', null],
  ['yusuf.hidayat', 'Yusuf Hidayat', 'admin', 'TKNO', 'DEP-05', null],
  ['budi.santoso', 'Budi Santoso', 'kurir', 'TKNO', 'DEP-30', 'KR-001'],
  ['eko.prabowo', 'Eko Prabowo', 'kurir', 'TKO', 'DEP-30', 'KR-002'],
  ['fajar.nugroho', 'Fajar Nugroho', 'kurir', 'TKNO', 'DEP-20', 'KR-003'],
  ['andi.saputra', 'Andi Saputra', 'penerima', 'TKO', 'DEP-01', null],
  ['rudi.hartono', 'Rudi Hartono', 'penerima', 'TKO', 'DEP-02', null],
  ['lestari.wulandari', 'Lestari Wulandari', 'penerima', 'TKO', 'DEP-03', null],
  ['bayu.firmansyah', 'Bayu Firmansyah', 'penerima', 'TKO', 'DEP-04', null],
  ['nur.aisyah', 'Nur Aisyah', 'penerima', 'TKO', 'DEP-06', null],
  ['dimas.pratama', 'Dimas Pratama', 'penerima', 'TKO', 'DEP-07', null],
  ['ratna.sari', 'Ratna Sari', 'penerima', 'TKO', 'DEP-08', null],
  ['ilham.maulana', 'Ilham Maulana', 'penerima', 'TKNO', 'DEP-09', null],
  ['hendra.wijaya', 'Hendra Wijaya', 'penerima', 'TKO', 'DEP-10', null],
  ['taufik.hidayat', 'Taufik Hidayat', 'penerima', 'TKO', 'DEP-11', null],
  ['wahyu.setiawan', 'Wahyu Setiawan', 'penerima', 'TKNO', 'DEP-12', null],
  ['fitri.handayani', 'Fitri Handayani', 'penerima', 'TKO', 'DEP-13', null],
  ['siti.aminah', 'Siti Aminah', 'penerima', 'TKO', 'DEP-14', null],
  ['arief.rahman', 'Arief Rahman', 'penerima', 'TKO', 'DEP-15', null],
  ['galih.permana', 'Galih Permana', 'penerima', 'TKO', 'DEP-16', null],
  ['yogi.kurniawan', 'Yogi Kurniawan', 'penerima', 'TKO', 'DEP-17', null],
  ['asep.sunarya', 'Asep Sunarya', 'penerima', 'TKNO', 'DEP-18', null],
  ['dedi.supriadi', 'Dedi Supriadi', 'penerima', 'TKO', 'DEP-19', null],
  ['rizki.ramadhan', 'Rizki Ramadhan', 'penerima', 'TKNO', 'DEP-20', null],
  ['melati.kusuma', 'Melati Kusuma', 'penerima', 'TKO', 'DEP-21', null],
  ['gilang.saputra', 'Gilang Saputra', 'penerima', 'TKO', 'DEP-22', null],
  ['hana.pertiwi', 'Hana Pertiwi', 'penerima', 'TKO', 'DEP-23', null],
  ['agus.prasetyo', 'Agus Prasetyo', 'penerima', 'TKO', 'DEP-24', null],
  ['indah.permatasari', 'Indah Permatasari', 'penerima', 'TKO', 'DEP-25', null],
  ['sri.rahayu', 'Sri Rahayu', 'penerima', 'TKO', 'DEP-26', null],
  ['dewi.lestari', 'Dewi Lestari', 'penerima', 'TKO', 'DEP-27', null],
  ['rahmat.hidayat', 'Rahmat Hidayat', 'penerima', 'TKO', 'DEP-28', null],
  ['putri.anggraini', 'Putri Anggraini', 'penerima', 'TKO', 'DEP-29', null],
  ['yanti.susanti', 'Yanti Susanti', 'penerima', 'TKNO', 'DEP-30', null],
  ['joko.susilo', 'Joko Susilo', 'penerima', 'TKNO', 'DEP-31', null],
  ['teguh.wibowo', 'Teguh Wibowo', 'penerima', 'TKO', 'DEP-32', null],
  ['nanda.oktaviani', 'Nanda Oktaviani', 'penerima', 'TKO', 'DEP-33', null],
  ['bambang.kurniawan', 'Bambang Kurniawan', 'penerima', 'TKO', 'DEP-34', null],
  ['maya.putri', 'Maya Putri', 'penerima', 'TKNO', 'DEP-35', null],
  // pengguna kedua di beberapa departemen
  ['reza.pahlevi', 'Reza Pahlevi', 'penerima', 'TKO', 'DEP-01', null],
  ['irfan.hakim', 'Irfan Hakim', 'penerima', 'TKO', 'DEP-10', null],
  ['wulan.safitri', 'Wulan Safitri', 'penerima', 'TKNO', 'DEP-13', null],
  ['fauzan.akbar', 'Fauzan Akbar', 'penerima', 'TKNO', 'DEP-14', null],
  ['anisa.rahmawati', 'Anisa Rahmawati', 'penerima', 'TKO', 'DEP-24', null],
  ['citra.maharani', 'Citra Maharani', 'penerima', 'TKO', 'DEP-27', null],
  ['sinta.dewi', 'Sinta Dewi', 'penerima', 'TKO', 'DEP-30', null],
  ['hadi.kusnadi', 'Hadi Kusnadi', 'penerima', 'TKNO', 'DEP-35', null],
];
export const USERS: (Omit<SeedUser, 'dept'> & { deptId: string; hp: string })[] = U.map(([username, nama, role, status, deptId, kurir], i) => ({
  id: username.split('.')[0] + (U.findIndex(x => x[0].split('.')[0] === username.split('.')[0]) === i ? '' : '-' + i),
  username, nama, role, status, deptId, kurir,
  hp: '+62 8' + (11 + (i * 7) % 70) + '-••••••-' + String(1000 + (i * 7919) % 9000),
}));
const JENIS = [['JD-001', 'Kontrak'], ['JD-002', 'Surat Keputusan'], ['JD-003', 'Laporan Audit'], ['JD-004', 'Perjanjian'], ['JD-005', 'Surat Masuk/Keluar']];
const KURIRS = [['KR-001', 'Budi Santoso', '0812-5550-8815'], ['KR-002', 'Eko Prabowo', '0813-5550-2290'], ['KR-003', 'Fajar Nugroho', '0857-5550-4127']];
const STIKER = [['DOTS-0010', 'Prosedur Operasional', 'Umum'], ['DOTS-0011', 'Laporan Keuangan Bulanan', 'Rahasia'], ['DOTS-0012', 'Notulen Rapat Direksi', 'Rahasia']];

// id, nama, jenis, kerahasiaan, pengirim, penerima (departemen tujuan mengikuti departemen penerima), tahap akhir, umur (jam), kurir
const DOCS: [string, string, string, string, string, string, string, number, string][] = [
  ['DOTS-0101', 'Kontrak Pengadaan Bahan Baku', 'JD-001', 'Rahasia', 'PT Mitra Agro Sejahtera', 'Dewi Lestari', 'done', 120, 'KR-001'],
  ['DOTS-0102', 'Laporan Audit Internal Q3 2026', 'JD-003', 'Rahasia', 'Divisi Audit Internal', 'Rudi Hartono', 'done', 96, 'KR-002'],
  ['DOTS-0103', 'SK Mutasi Karyawan Oktober', 'JD-002', 'Umum', 'Biro SDM', 'Agus Prasetyo', 'done', 72, 'KR-001'],
  ['DOTS-0104', 'Perjanjian Kerja Sama Logistik', 'JD-004', 'Rahasia', 'PT Nusantara Logistik', 'Maya Putri', 'done', 48, 'KR-002'],
  ['DOTS-0105', 'Surat Undangan Rapat Koordinasi', 'JD-005', 'Umum', 'Sekretariat Direksi', 'Hendra Wijaya', 'done', 30, 'KR-001'],
  ['DOTS-0106', 'Laporan Keuangan Bulanan Oktober', 'JD-003', 'Rahasia', 'Divisi Akuntansi', 'Dewi Lestari', 'delivered', 3, 'KR-001'],
  ['DOTS-0107', 'Perjanjian Sewa Gudang', 'JD-004', 'Umum', 'PT Gudang Prima', 'Maya Putri', 'delivered', 2.5, 'KR-002'],
  ['DOTS-0108', 'SK Kenaikan Jabatan', 'JD-002', 'Rahasia', 'Biro SDM', 'Agus Prasetyo', 'transit', 2, 'KR-001'],
  ['DOTS-0109', 'Kontrak Pemeliharaan Mesin Pabrik', 'JD-001', 'Umum', 'PT Teknik Mandiri', 'Siti Aminah', 'transit', 1.5, 'KR-002'],
  ['DOTS-0110', 'Surat Pemberitahuan Audit Eksternal', 'JD-005', 'Umum', 'Kantor Akuntan Publik', 'Rudi Hartono', 'failed', 6, 'KR-001'],
  ['DOTS-0111', 'Notulen Rapat Direksi Oktober', 'JD-005', 'Rahasia', 'Sekretariat Direksi', 'Dewi Lestari', 'transit', 1, 'KR-002'],
  ['DOTS-0112', 'Draft Perjanjian Kemitraan Distributor', 'JD-004', 'Rahasia', 'Divisi Pemasaran', 'Maya Putri', 'reg', 0.7, ''],
  ['DOTS-0113', 'Surat Permohonan Izin Operasional', 'JD-005', 'Umum', 'Dinas Perindustrian', 'Hendra Wijaya', 'reg', 0.5, ''],
  ['DOTS-0114', 'Laporan Audit Keselamatan Kerja', 'JD-003', 'Umum', 'Divisi K3', 'Siti Aminah', 'reg', 0.2, ''],
  ['DOTS-0115', 'Rencana Kerja & Anggaran 2027', 'JD-003', 'Rahasia', 'Direktorat Keuangan', 'Sri Rahayu', 'done', 140, 'KR-003'],
  ['DOTS-0116', 'Laporan Inspeksi Boiler Pabrik I-B', 'JD-003', 'Umum', 'PT Inspeksi Nusantara', 'Arief Rahman', 'done', 90, 'KR-003'],
  ['DOTS-0117', 'Kontrak Lisensi Perangkat Lunak ERP', 'JD-001', 'Rahasia', 'PT Solusi Digital Indonesia', 'Galih Permana', 'delivered', 4, 'KR-003'],
  ['DOTS-0118', 'Surat Penawaran Harga Suku Cadang', 'JD-005', 'Umum', 'CV Sinar Teknik', 'Teguh Wibowo', 'transit', 3, 'KR-003'],
  ['DOTS-0119', 'Laporan Produksi NPK November', 'JD-003', 'Umum', 'Dept. Operasi Pabrik NPK & Pengantongan (NPK)', 'Wahyu Setiawan', 'done', 60, 'KR-001'],
  ['DOTS-0120', 'Proposal Program TJSL Desa Binaan', 'JD-005', 'Umum', 'Yayasan Karawang Hijau', 'Bayu Firmansyah', 'failed', 10, 'KR-003'],
  ['DOTS-0121', 'Register Risiko Korporasi 2027', 'JD-003', 'Rahasia', 'Dept. Manajemen Risiko Korporasi (MRK)', 'Bambang Kurniawan', 'reg', 1.2, ''],
  ['DOTS-0122', 'Berita Acara Penerimaan Barang Gudang', 'JD-005', 'Umum', 'PT Logistik Pupuk Indonesia', 'Nanda Oktaviani', 'done', 26, 'KR-002'],
  ['DOTS-0123', 'Rilis Pers Kinerja Kuartal III', 'JD-005', 'Umum', 'Dept. Komunikasi Korporat (KOM)', 'Lestari Wulandari', 'delivered', 1.8, 'KR-001'],
  ['DOTS-0124', 'Kajian Efisiensi Energi Amonia', 'JD-003', 'Umum', 'Dept. Riset', 'Fitri Handayani', 'reg', 0.4, ''],
];

const ST: Record<string, [string, string]> = {
  reg: ['Dokumen Didaftarkan', '{adm}'],
  transit: ['Dalam Perjalanan', 'Dibawa kurir {k}'],
  failed: ['Menunggu Penerimaan', 'Dibawa kurir {k} (belum diterima)'],
  delivered: ['Menunggu Penerimaan', 'Diserahkan ke {p}'],
  done: ['Selesai', 'Diterima oleh {p}'],
};
const FLOW: Record<string, string[]> = {
  reg: ['reg'], transit: ['reg', 'pickup'], failed: ['reg', 'pickup', 'failed'],
  delivered: ['reg', 'pickup', 'delivered'], done: ['reg', 'pickup', 'delivered', 'done'],
};
const A: Record<string, [string, string, string, string]> = {
  reg: ['Dokumen didaftarkan', 'Admin', 'Rina Marlina', 'Registrasi dengan ID otomatis'],
  pickup: ['Dokumen diambil kurir', 'Admin', 'Rina Marlina', 'Diserahkan Admin ke {k} (ID {kid})'],
  failed: ['Belum berhasil diterima', 'Kurir', '{k}', 'Penerima tidak di tempat'],
  delivered: ['Diserahkan ke penerima', 'Kurir', '{k}', 'Foto dokumen tersimpan sebagai bukti'],
  done: ['Penerimaan dikonfirmasi', 'Penerima', '{p}', 'Dokumen fisik telah diterima penerima'],
};

/** Label departemen dari DATABASE (id → "Nama (KODE)"). Gagal jelas bila departemen akun dummy belum ada. */
async function deptLabels(c: PoolClient): Promise<Record<string, string>> {
  const rows = (await c.query('SELECT id, kode, nama FROM departemen')).rows;
  const D: Record<string, string> = Object.fromEntries(rows.map((r: any) => [r.id, deptLabel(r.nama, r.kode)]));
  const miss = [...new Set(USERS.map(u => u.deptId))].filter(id => !D[id]);
  if (miss.length) throw new Error('Departemen ' + miss.join(', ') + ' belum ada di tabel departemen. Jalankan "npm run db:migrate" dulu.');
  return D;
}

/**
 * Tambah akun dummy TANPA menghapus apa pun (aman dijalankan berulang): akun yang username-nya sudah ada dilewati
 * (ON CONFLICT DO NOTHING), jadi tidak ada duplikasi dan data asli tidak ditimpa. Dipakai `npm run db:seed:users`.
 */
export async function upsertDummyUsers(c: PoolClient): Promise<{ added: string[]; skipped: string[] }> {
  const D = await deptLabels(c), hash = await bcrypt.hash(DEMO_PASSWORD, 10), added: string[] = [], skipped: string[] = [];
  for (const [id, nama, hp] of KURIRS) await c.query('INSERT INTO kurirs(id,nama,hp) VALUES($1,$2,$3) ON CONFLICT (id) DO NOTHING', [id, nama, hp]);
  for (const u of USERS) {
    const r = await c.query(`INSERT INTO users(id,username,password_hash,nama,role,status,dept,dept_id,hp,kurir_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`,
      [u.id, u.username, hash, u.nama, u.role, u.status, D[u.deptId], u.deptId, u.hp, u.kurir]);
    (r.rowCount ? added : skipped).push(u.username);
    if (u.role === 'penerima') await c.query(`INSERT INTO employees(nama,dept,dept_id) SELECT $1,$2,$3
      WHERE NOT EXISTS (SELECT 1 FROM employees WHERE lower(nama)=lower($1))`, [u.nama, D[u.deptId], u.deptId]);
  }
  return { added, skipped };
}

/** Mengosongkan semua tabel lalu mengisi ulang data dummy (waktu dihitung relatif terhadap sekarang). */
export async function resetAndSeed(c: PoolClient) {
  await c.query('TRUNCATE notifications, document_history, documents, qr_stickers, users, employees, jenis_dokumen, kurirs RESTART IDENTITY CASCADE');
  // Tabel departemen TIDAK di-truncate: datanya milik database (diisi migrasi db/schema.sql) dan dibaca dari sana.
  const D = await deptLabels(c), admLabel = D[ADM_DEPT_ID];
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  for (const [id, nama] of JENIS) await c.query('INSERT INTO jenis_dokumen(id,nama) VALUES($1,$2)', [id, nama]);
  for (const [id, nama, hp] of KURIRS) await c.query('INSERT INTO kurirs(id,nama,hp) VALUES($1,$2,$3)', [id, nama, hp]);
  for (const u of USERS) {
    await c.query('INSERT INTO users(id,username,password_hash,nama,role,status,dept,dept_id,hp,kurir_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [u.id, u.username, hash, u.nama, u.role, u.status, D[u.deptId], u.deptId, u.hp, u.kurir]);
    if (u.role === 'penerima') await c.query('INSERT INTO employees(nama,dept,dept_id) VALUES($1,$2,$3)', [u.nama, D[u.deptId], u.deptId]);
  }
  for (const s of STIKER) await c.query('INSERT INTO qr_stickers(code,nama,tipe) VALUES($1,$2,$3)', s);

  const kName = Object.fromEntries(KURIRS.map(k => [k[0], k[1]]));
  const jName = Object.fromEntries(JENIS.map(j => [j[0], j[1]]));
  const userOf = (nama: string) => USERS.find(u => u.nama === nama)?.id;
  const kurirUser = (kid: string) => USERS.find(u => u.kurir === kid)?.id;
  const admins = USERS.filter(u => u.role === 'admin').map(u => u.id);
  void jName;

  for (const [id, nama, jid, tipe, peng, pen, stage, jam, kid] of DOCS) {
    const dept = D[USERS.find(u => u.nama === pen)!.deptId];
    const k = kName[kid] || '';
    const rep = (s: string) => s.replace(/\{k\}/g, k).replace(/\{kid\}/g, kid).replace(/\{p\}/g, pen);
    const steps = FLOW[stage], n = steps.length;
    const t0 = Date.now() - jam * 36e5, t1 = Date.now() - Math.min(jam * 0.3, 0.4) * 36e5;
    const times = steps.map((_, i) => new Date(n > 1 ? t0 + (t1 - t0) * i / (n - 1) : t0));
    await c.query(
      `INSERT INTO documents(id,nama,tipe,jenis_id,pengirim,penerima,dept_tujuan,dept_asal,metode,qr,status,stage,lokasi,kurir_id,alasan,catatan,registered_by,dibuat,upd)
       VALUES($1,$2,$3,$4,$5,$6,$7,$15,'Manual',$1,$8,$9,$10,$11,$12,'', 'rina',$13,$14)`,
      [id, nama, tipe, jid, peng, pen, dept, ST[stage][0], stage, rep(ST[stage][1]).replace('{adm}', admLabel), kid || null,
        stage === 'failed' ? 'Penerima tidak di tempat' : '', times[0], times[n - 1], admLabel]);
    const lb = tipe === 'Rahasia' ? id : id + ' (' + nama + ')';
    for (let i = 0; i < n; i++) {
      const a = steps[i], [aksi, peran, oleh, ket] = A[a];
      await c.query('INSERT INTO document_history(doc_id,t,aksi,oleh,peran,ket) VALUES($1,$2,$3,$4,$5,$6)', [id, times[i], aksi, rep(oleh), peran, rep(ket)]);
      const last = i === n - 1;
      const N = async (users: (string | undefined)[], judul: string, teks: string) => {
        for (const u of new Set(users.filter(Boolean) as string[]))
          await c.query('INSERT INTO notifications(user_id,doc_id,judul,teks,t,read) VALUES($1,$2,$3,$4,$5,$6)', [u, id, judul, teks, times[i], !last]);
      };
      if (a === 'reg') await N([userOf(pen)], 'Dokumen Baru Terdaftar', 'Dokumen ' + id + ' telah didaftarkan dan menunggu proses Handover.');
      if (a === 'pickup') {
        await N([kurirUser(kid)], 'Dokumen Siap Diantar', 'Dokumen ' + lb + ' ditugaskan kepada Anda. Antar ke ' + pen + '.');
        await N([userOf(pen)], 'Dokumen dalam Perjalanan', 'Dokumen ' + lb + ' sedang dalam perjalanan kepada Anda.');
      }
      if (a === 'failed') await N(admins, 'Dokumen Belum Diterima', lb + ' belum berhasil diterima: Penerima tidak di tempat');
      if (a === 'delivered') {
        await N([userOf(pen)], 'Dokumen Diserahkan Kurir', 'Kurir ' + k + ' menyerahkan dokumen ' + lb + ' kepada Anda. Mohon konfirmasi penerimaan.');
        await N(admins, 'Dokumen Diserahkan ke Penerima', 'Kurir ' + k + ' menyerahkan ' + lb + ' kepada ' + pen + '.');
      }
      if (a === 'done') {
        await N(admins, 'Dokumen Berhasil Diterima', lb + ' dikonfirmasi diterima oleh ' + pen + '.');
        await N([kurirUser(kid)], 'Dokumen Berhasil Diterima', lb + ' telah dikonfirmasi penerima.');
      }
    }
  }
}
