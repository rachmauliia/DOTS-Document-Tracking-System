import { query } from './db';
import type { AppState, Doc, Me } from '../lib/types';
import { deptLabel } from '../lib/shared';

const iso = (v: any) => (v instanceof Date ? v.toISOString() : v);

/** Seluruh data yang boleh dilihat pengguna: Admin semua, Kurir hanya tugasnya, Penerima hanya miliknya. */
export async function loadState(me: Me): Promise<AppState> {
  const where = me.role === 'admin' ? 'TRUE' : me.role === 'kurir' ? 'd.kurir_id = $1' : 'd.penerima = $1';
  const params = me.role === 'admin' ? [] : [me.role === 'kurir' ? me.kurirId : me.nama];
  const rows = await query(
    `SELECT d.*, k.nama AS kurir_nama, j.nama AS jenis_nama
       FROM documents d
       LEFT JOIN kurirs k ON k.id = d.kurir_id
       LEFT JOIN jenis_dokumen j ON j.id = d.jenis_id
      WHERE ${where} ORDER BY d.dibuat DESC, d.id DESC`, params);
  const ids = rows.map(r => r.id);
  const hist = ids.length
    ? await query('SELECT * FROM document_history WHERE doc_id = ANY($1) ORDER BY t ASC, id ASC', [ids])
    : [];
  const byDoc: Record<string, any[]> = {};
  hist.forEach(h => (byDoc[h.doc_id] ||= []).push({ t: iso(h.t), aksi: h.aksi, oleh: h.oleh, peran: h.peran, ket: h.ket, foto: h.foto, wajah: h.wajah }));
  const docs: Doc[] = rows.map(r => ({
    id: r.id, nama: r.nama, tipe: r.tipe, jenisId: r.jenis_id || '', jenis: r.jenis_nama || '',
    pengirim: r.pengirim, penerima: r.penerima, deptTujuan: r.dept_tujuan, deptAsal: r.dept_asal,
    metode: r.metode, qr: r.qr, status: r.status, stage: r.stage, lokasi: r.lokasi,
    kurir: r.kurir_nama || '', kurirId: r.kurir_id || '', alasan: r.alasan, catatan: r.catatan,
    registeredBy: r.registered_by || '', dibuat: iso(r.dibuat), upd: iso(r.upd), hist: byDoc[r.id] || [],
  }));
  const notifs = (await query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY t DESC', [me.id]))
    .map(n => ({ id: n.id, t: iso(n.t), judul: n.judul, teks: n.teks, doc: n.doc_id, read: n.read }));
  const jenis = await query('SELECT id, nama FROM jenis_dokumen ORDER BY id');
  const kurirs = (await query(`SELECT k.id, k.nama, k.hp, u.dept, u.dept_id FROM kurirs k
      LEFT JOIN LATERAL (SELECT dept, dept_id FROM users WHERE kurir_id = k.id AND role = 'kurir' LIMIT 1) u ON TRUE ORDER BY k.id`))
    .map(k => ({ id: k.id, nama: k.nama, hp: k.hp, dept: k.dept || '', deptId: k.dept_id || '' }));
  const isAdmin = me.role === 'admin';
  const employees = isAdmin ? await query('SELECT nama, dept FROM employees ORDER BY nama') : [];
  // Master departemen (35 data) + jumlah pengguna/karyawan per departemen (untuk tampilan "dipakai")
  const depts = isAdmin ? (await query(`SELECT d.id, coalesce(d.kode,'') AS kode, d.nama,
      (SELECT count(*) FROM users u WHERE u.dept_id = d.id)::int + (SELECT count(*) FROM employees e WHERE e.dept_id = d.id AND NOT EXISTS (SELECT 1 FROM users u2 WHERE u2.nama = e.nama AND u2.dept_id = d.id))::int AS n
      FROM departemen d ORDER BY d.id`)).map(d => ({ id: d.id, kode: d.kode, nama: d.nama, label: deptLabel(d.nama, d.kode), n: d.n })) : [];
  const stikers: AppState['stikers'] = {};
  if (isAdmin) (await query('SELECT * FROM qr_stickers')).forEach(s => (stikers[s.code] = { nama: s.nama, tipe: s.tipe }));
  return { me, docs, notifs, jenis, kurirs: isAdmin || me.role === 'kurir' ? kurirs : [], employees, depts, stikers };
}
