import bcrypt from 'bcryptjs';
import type { PoolClient } from 'pg';
import { DEMO_PASSWORD } from '../lib/shared';

/* ========================= DATA DUMMY =========================
 * ADMIN     : Rina Marlina
 * KURIR     : Budi Santoso (KR-001), Eko Prabowo (KR-002)
 * PENERIMA  : Dewi Lestari, Agus Prasetyo, Maya Putri, Hendra Wijaya, Siti Aminah, Rudi Hartono
 * Password semua akun: demo123  |  Verifikasi: nomor internal pada pop-up bar login
 * ============================================================= */
export const USERS = [
  { id: 'rina', username: 'rina.marlina', nama: 'Rina Marlina', role: 'admin', status: 'TKO', dept: 'Administrasi Korporat', hp: '+62 812-••••••-4471', kurir: null },
  { id: 'budi', username: 'budi.santoso', nama: 'Budi Santoso', role: 'kurir', status: 'TKNO', dept: 'Logistik', hp: '+62 812-••••••-8815', kurir: 'KR-001' },
  { id: 'eko', username: 'eko.prabowo', nama: 'Eko Prabowo', role: 'kurir', status: 'TKO', dept: 'Logistik', hp: '+62 813-••••••-2290', kurir: 'KR-002' },
  { id: 'dewi', username: 'dewi.lestari', nama: 'Dewi Lestari', role: 'penerima', status: 'TKO', dept: 'Keuangan', hp: '+62 811-••••••-6403', kurir: null },
  { id: 'agus', username: 'agus.prasetyo', nama: 'Agus Prasetyo', role: 'penerima', status: 'TKO', dept: 'SDM', hp: '+62 821-••••••-7718', kurir: null },
  { id: 'maya', username: 'maya.putri', nama: 'Maya Putri', role: 'penerima', status: 'TKNO', dept: 'Hukum', hp: '+62 878-••••••-5526', kurir: null },
  { id: 'hendra', username: 'hendra.wijaya', nama: 'Hendra Wijaya', role: 'penerima', status: 'TKO', dept: 'Operasional', hp: '+62 822-••••••-3150', kurir: null },
  { id: 'siti', username: 'siti.aminah', nama: 'Siti Aminah', role: 'penerima', status: 'TKO', dept: 'Teknik', hp: '+62 857-••••••-9042', kurir: null },
  { id: 'rudi', username: 'rudi.hartono', nama: 'Rudi Hartono', role: 'penerima', status: 'TKO', dept: 'Keuangan', hp: '+62 815-••••••-1768', kurir: null },
];
const JENIS = [['JD-001', 'Kontrak'], ['JD-002', 'Surat Keputusan'], ['JD-003', 'Laporan Audit'], ['JD-004', 'Perjanjian'], ['JD-005', 'Surat Masuk/Keluar']];
const KURIRS = [['KR-001', 'Budi Santoso', '0812-5550-8815'], ['KR-002', 'Eko Prabowo', '0813-5550-2290']];
const STIKER = [['DOTS-0010', 'Prosedur Operasional', 'Umum'], ['DOTS-0011', 'Laporan Keuangan Bulanan', 'Rahasia'], ['DOTS-0012', 'Notulen Rapat Direksi', 'Rahasia']];

// id, nama, jenis, kerahasiaan, pengirim, penerima, dept, tahap akhir, umur (jam), kurir
const DOCS: [string, string, string, string, string, string, string, string, number, string][] = [
  ['DOTS-0101', 'Kontrak Pengadaan Bahan Baku', 'JD-001', 'Rahasia', 'PT Mitra Agro Sejahtera', 'Dewi Lestari', 'Keuangan', 'done', 120, 'KR-001'],
  ['DOTS-0102', 'Laporan Audit Internal Q3 2026', 'JD-003', 'Rahasia', 'Divisi Audit Internal', 'Rudi Hartono', 'Keuangan', 'done', 96, 'KR-002'],
  ['DOTS-0103', 'SK Mutasi Karyawan Oktober', 'JD-002', 'Umum', 'Biro SDM', 'Agus Prasetyo', 'SDM', 'done', 72, 'KR-001'],
  ['DOTS-0104', 'Perjanjian Kerja Sama Logistik', 'JD-004', 'Rahasia', 'PT Nusantara Logistik', 'Maya Putri', 'Hukum', 'done', 48, 'KR-002'],
  ['DOTS-0105', 'Surat Undangan Rapat Koordinasi', 'JD-005', 'Umum', 'Sekretariat Direksi', 'Hendra Wijaya', 'Operasional', 'done', 30, 'KR-001'],
  ['DOTS-0106', 'Laporan Keuangan Bulanan Oktober', 'JD-003', 'Rahasia', 'Divisi Akuntansi', 'Dewi Lestari', 'Keuangan', 'delivered', 3, 'KR-001'],
  ['DOTS-0107', 'Perjanjian Sewa Gudang', 'JD-004', 'Umum', 'PT Gudang Prima', 'Maya Putri', 'Hukum', 'delivered', 2.5, 'KR-002'],
  ['DOTS-0108', 'SK Kenaikan Jabatan', 'JD-002', 'Rahasia', 'Biro SDM', 'Agus Prasetyo', 'SDM', 'transit', 2, 'KR-001'],
  ['DOTS-0109', 'Kontrak Pemeliharaan Mesin Pabrik', 'JD-001', 'Umum', 'PT Teknik Mandiri', 'Siti Aminah', 'Teknik', 'transit', 1.5, 'KR-002'],
  ['DOTS-0110', 'Surat Pemberitahuan Audit Eksternal', 'JD-005', 'Umum', 'Kantor Akuntan Publik', 'Rudi Hartono', 'Keuangan', 'failed', 6, 'KR-001'],
  ['DOTS-0111', 'Notulen Rapat Direksi Oktober', 'JD-005', 'Rahasia', 'Sekretariat Direksi', 'Dewi Lestari', 'Keuangan', 'transit', 1, 'KR-002'],
  ['DOTS-0112', 'Draft Perjanjian Kemitraan Distributor', 'JD-004', 'Rahasia', 'Divisi Pemasaran', 'Maya Putri', 'Hukum', 'reg', 0.7, ''],
  ['DOTS-0113', 'Surat Permohonan Izin Operasional', 'JD-005', 'Umum', 'Dinas Perindustrian', 'Hendra Wijaya', 'Operasional', 'reg', 0.5, ''],
  ['DOTS-0114', 'Laporan Audit Keselamatan Kerja', 'JD-003', 'Umum', 'Divisi K3', 'Siti Aminah', 'Teknik', 'reg', 0.2, ''],
];

const ST: Record<string, [string, string]> = {
  reg: ['Dokumen Didaftarkan', 'Administrasi Korporat'],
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

/** Mengosongkan semua tabel lalu mengisi ulang data dummy (waktu dihitung relatif terhadap sekarang). */
export async function resetAndSeed(c: PoolClient) {
  await c.query('TRUNCATE notifications, document_history, documents, qr_stickers, users, employees, jenis_dokumen, kurirs RESTART IDENTITY CASCADE');
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  for (const [id, nama] of JENIS) await c.query('INSERT INTO jenis_dokumen(id,nama) VALUES($1,$2)', [id, nama]);
  for (const [id, nama, hp] of KURIRS) await c.query('INSERT INTO kurirs(id,nama,hp) VALUES($1,$2,$3)', [id, nama, hp]);
  for (const u of USERS) {
    await c.query('INSERT INTO users(id,username,password_hash,nama,role,status,dept,hp,kurir_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [u.id, u.username, hash, u.nama, u.role, u.status, u.dept, u.hp, u.kurir]);
    if (u.role === 'penerima') await c.query('INSERT INTO employees(nama,dept) VALUES($1,$2)', [u.nama, u.dept]);
  }
  for (const s of STIKER) await c.query('INSERT INTO qr_stickers(code,nama,tipe) VALUES($1,$2,$3)', s);

  const kName = Object.fromEntries(KURIRS.map(k => [k[0], k[1]]));
  const jName = Object.fromEntries(JENIS.map(j => [j[0], j[1]]));
  const userOf = (nama: string) => USERS.find(u => u.nama === nama)?.id;
  const kurirUser = (kid: string) => USERS.find(u => u.kurir === kid)?.id;
  const admins = USERS.filter(u => u.role === 'admin').map(u => u.id);
  void jName;

  for (const [id, nama, jid, tipe, peng, pen, dept, stage, jam, kid] of DOCS) {
    const k = kName[kid] || '';
    const rep = (s: string) => s.replace(/\{k\}/g, k).replace(/\{kid\}/g, kid).replace(/\{p\}/g, pen);
    const steps = FLOW[stage], n = steps.length;
    const t0 = Date.now() - jam * 36e5, t1 = Date.now() - Math.min(jam * 0.3, 0.4) * 36e5;
    const times = steps.map((_, i) => new Date(n > 1 ? t0 + (t1 - t0) * i / (n - 1) : t0));
    await c.query(
      `INSERT INTO documents(id,nama,tipe,jenis_id,pengirim,penerima,dept_tujuan,dept_asal,metode,qr,status,stage,lokasi,kurir_id,alasan,catatan,registered_by,dibuat,upd)
       VALUES($1,$2,$3,$4,$5,$6,$7,'Administrasi Korporat','Manual',$1,$8,$9,$10,$11,$12,'', 'rina',$13,$14)`,
      [id, nama, tipe, jid, peng, pen, dept, ST[stage][0], stage, rep(ST[stage][1]), kid || null,
        stage === 'failed' ? 'Penerima tidak di tempat' : '', times[0], times[n - 1]]);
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
