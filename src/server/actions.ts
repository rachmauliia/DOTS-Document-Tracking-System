import type { PoolClient } from 'pg';
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { tx } from './db';
import { HttpError } from './auth';
import { ACT, ADM_DEPT_ID, canDo, deptLabel, isSec, nextDocId, resolveId, ALASAN } from '../lib/shared';
import type { Me } from '../lib/types';

const NOW = () => new Date();

async function getDoc(c: PoolClient, id: string, lock = true) {
  const r = await c.query(
    `SELECT d.*, k.nama AS kurir_nama FROM documents d LEFT JOIN kurirs k ON k.id=d.kurir_id WHERE d.id=$1 ${lock ? 'FOR UPDATE OF d' : ''}`, [id]);
  if (!r.rows[0]) throw new HttpError(404, 'Dokumen tidak ditemukan.');
  return r.rows[0];
}
const toCan = (d: any) => ({ stage: d.stage, kurirId: d.kurir_id || '', penerima: d.penerima });
const label = (d: any) => (isSec(d) ? d.id : d.id + ' (' + d.nama + ')');
const PERAN: Record<string, string> = { admin: 'Admin', kurir: 'Kurir', penerima: 'Penerima' };

async function addHist(c: PoolClient, id: string, me: Me, aksi: string, ket: string, ex?: { foto?: string | null; wajah?: string | null }) {
  const t = NOW();
  await c.query('INSERT INTO document_history(doc_id,t,aksi,oleh,peran,ket,foto,wajah) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [id, t, aksi, me.nama, PERAN[me.role], ket, ex?.foto || null, ex?.wajah || null]);
  await c.query('UPDATE documents SET upd=$2 WHERE id=$1', [id, t]);
}
export async function notifyUsers(c: PoolClient, userIds: (string | null | undefined)[], judul: string, teks: string, doc: string | null) {
  for (const u of new Set(userIds.filter(Boolean) as string[]))
    await c.query('INSERT INTO notifications(user_id,doc_id,judul,teks) VALUES($1,$2,$3,$4)', [u, doc, judul, teks]);
}
const adminIds = async (c: PoolClient) => (await c.query("SELECT id FROM users WHERE role='admin'")).rows.map(r => r.id);
const userByName = async (c: PoolClient, nama: string, role?: string) =>
  (await c.query('SELECT id FROM users WHERE nama=$1' + (role ? ' AND role=$2' : ''), role ? [nama, role] : [nama])).rows[0]?.id;
const kurirUser = async (c: PoolClient, kid: string) => (await c.query('SELECT id FROM users WHERE kurir_id=$1', [kid])).rows[0]?.id;

/* ---------- Registrasi (Admin) ---------- */
interface DocInput { nama: string; jenisId: string; tipe: string; pengirim: string; penerima: string; catatan?: string; metode?: string; qr?: string }

async function validateInput(c: PoolClient, b: DocInput) {
  const nama = String(b.nama || '').trim();
  if (!nama) throw new HttpError(400, 'Nama dokumen wajib diisi.');
  if (nama.length > 200 || String(b.pengirim || '').length > 200 || String(b.catatan || '').length > 1000)
    throw new HttpError(400, 'Isian terlalu panjang (nama/pengirim maks. 200, catatan maks. 1000 karakter).');
  const j = (await c.query('SELECT id FROM jenis_dokumen WHERE id=$1', [b.jenisId])).rows[0];
  if (!j) throw new HttpError(400, 'Pilih jenis dokumen.');
  if (!['Umum', 'Rahasia'].includes(b.tipe)) throw new HttpError(400, 'Kerahasiaan dokumen tidak valid.');
  const pengirim = String(b.pengirim || '').trim();
  if (!pengirim) throw new HttpError(400, 'Nama pengirim wajib diisi.');
  const em = (await c.query('SELECT nama, dept FROM employees WHERE lower(nama)=lower($1)', [String(b.penerima || '').trim()])).rows[0];
  if (!em) throw new HttpError(400, 'Pilih penerima dari daftar karyawan.');
  return { nama, jenisId: j.id, tipe: b.tipe, pengirim, penerima: em.nama, dept: em.dept, catatan: String(b.catatan || '').trim() };
}

export async function createDoc(me: Me, b: DocInput) {
  return tx(async c => {
    await c.query('SELECT pg_advisory_xact_lock(4242)');
    const v = await validateInput(c, b);
    const all = (await c.query('SELECT id, qr FROM documents')).rows;
    const metode = b.metode === 'QR' ? 'QR' : 'Manual';
    const x = resolveId({ metode, qr: String(b.qr || '') }, all, () => nextDocId(all.map(r => r.id)));
    if (x.err) throw new HttpError(400, x.err);
    const t = NOW();
    await c.query(
      `INSERT INTO documents(id,nama,tipe,jenis_id,pengirim,penerima,dept_tujuan,dept_asal,metode,qr,status,stage,lokasi,catatan,registered_by,dibuat,upd)
       VALUES($1,$2,$3,$4,$5,$6,$7,'Dept. Administrasi Korporat (ADM)',$8,$9,'Dokumen Didaftarkan','reg','Dept. Administrasi Korporat (ADM)',$10,$11,$12,$12)`,
      [x.id, v.nama, v.tipe, v.jenisId, v.pengirim, v.penerima, v.dept, metode, x.qr, v.catatan, me.id, t]);
    await c.query('INSERT INTO document_history(doc_id,t,aksi,oleh,peran,ket) VALUES($1,$2,$3,$4,$5,$6)',
      [x.id, t, 'Dokumen didaftarkan', me.nama, 'Admin', 'Registrasi ' + (metode === 'QR' ? 'dengan QR Code' : 'dengan ID otomatis')]);
    await notifyUsers(c, [await userByName(c, v.penerima, 'penerima')], 'Dokumen Baru Terdaftar',
      'Dokumen ' + x.id + ' telah didaftarkan dan menunggu proses Handover.', x.id);
    return { id: x.id };
  });
}

export async function updateDoc(me: Me, id: string, b: DocInput) {
  return tx(async c => {
    const d = await getDoc(c, id);
    if (!canDo('manage', toCan(d), me)) throw new HttpError(403, 'Hanya dokumen yang belum diserahkan ke kurir yang bisa diubah.');
    const v = await validateInput(c, b);
    await c.query('UPDATE documents SET nama=$2,jenis_id=$3,tipe=$4,pengirim=$5,penerima=$6,dept_tujuan=$7,catatan=$8 WHERE id=$1',
      [id, v.nama, v.jenisId, v.tipe, v.pengirim, v.penerima, v.dept, v.catatan]);
    await addHist(c, id, me, 'Data dokumen diubah', 'Data diperbarui oleh Admin');
    return { id };
  });
}

export async function deleteDoc(me: Me, id: string) {
  return tx(async c => {
    const d = await getDoc(c, id);
    if (!canDo('manage', toCan(d), me)) throw new HttpError(403, 'Hanya dokumen yang belum diserahkan ke kurir yang bisa dihapus.');
    await c.query('DELETE FROM documents WHERE id=$1', [id]); // riwayat & notifikasi ikut terhapus (CASCADE)
    return { id };
  });
}

/* ---------- Handover ---------- */
/** Validasi gambar bukti: data URL base64 yang isinya benar-benar JPEG/PNG/WEBP (dicek dari magic bytes). */
const okImg = (s: any) => {
  if (typeof s !== 'string' || s.length > 2_500_000) return false;
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(s);
  if (!m) return false;
  const h = Buffer.from(m[2].slice(0, 24), 'base64');
  if (m[1] === 'jpeg') return h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
  if (m[1] === 'png') return h.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return h.subarray(0, 4).toString() === 'RIFF' && h.subarray(8, 12).toString() === 'WEBP';
};

export async function runAction(me: Me, id: string, b: any) {
  const type = String(b.type);
  if (!ACT[type]) throw new HttpError(400, 'Aksi tidak dikenal.');
  return tx(async c => {
    const d = await getDoc(c, id);
    if (!canDo(type, toCan(d), me)) throw new HttpError(403, 'Aksi ini tidak diizinkan untuk akun Anda.');
    const lb = label(d);

    if (type === 'pickup') {
      const k = (await c.query('SELECT * FROM kurirs WHERE id=$1', [b.kurirId])).rows[0];
      if (!k) throw new HttpError(400, 'Pilih kurir terlebih dahulu.');
      await c.query("UPDATE documents SET kurir_id=$2, stage='transit', status='Dalam Perjalanan', lokasi=$3, alasan='' WHERE id=$1",
        [id, k.id, 'Dibawa kurir ' + k.nama]);
      await addHist(c, id, me, 'Dokumen diambil kurir', 'Diserahkan Admin ke ' + k.nama + ' (ID ' + k.id + ')');
      await notifyUsers(c, [await kurirUser(c, k.id)], 'Dokumen Siap Diantar', 'Dokumen ' + lb + ' ditugaskan kepada Anda. Antar ke ' + d.penerima + '.', id);
      await notifyUsers(c, [await userByName(c, d.penerima, 'penerima')], 'Dokumen dalam Perjalanan', 'Dokumen ' + lb + ' sedang dalam perjalanan kepada Anda.', id);
    }

    if (type === 'deliver') {
      const sec = isSec(d);
      if (sec && !okImg(b.wajah)) throw new HttpError(400, 'Verifikasi wajah wajib dilakukan.');
      if (!okImg(b.foto)) throw new HttpError(400, 'Foto dokumen wajib diambil atau diunggah.');
      // Verifikasi QR (opsional): bila dikirim, isinya wajib sama dengan ID/kode QR dokumen ini.
      const qr = b.qr == null || b.qr === '' ? '' : String(b.qr).trim().toUpperCase().slice(0, 64);
      if (qr && qr !== d.id && qr !== String(d.qr || '').toUpperCase()) throw new HttpError(400, 'QR yang dipindai tidak cocok dengan dokumen ini.');
      await c.query("UPDATE documents SET stage='delivered', status='Menunggu Penerimaan', lokasi=$2, alasan='' WHERE id=$1", [id, 'Diserahkan ke ' + d.penerima]);
      await addHist(c, id, me, 'Diserahkan ke penerima',
        (sec ? 'Scan wajah dan foto dokumen tersimpan sebagai bukti' : 'Foto dokumen tersimpan sebagai bukti') + (qr ? ' · QR dokumen terverifikasi' : ''),
        { foto: b.foto, wajah: sec ? b.wajah : null });
      await notifyUsers(c, [await userByName(c, d.penerima, 'penerima')], 'Dokumen Diserahkan Kurir',
        'Kurir ' + d.kurir_nama + ' menyerahkan dokumen ' + lb + ' kepada Anda. Mohon konfirmasi penerimaan.', id);
      await notifyUsers(c, await adminIds(c), 'Dokumen Diserahkan ke Penerima', 'Kurir ' + d.kurir_nama + ' menyerahkan ' + lb + ' kepada ' + d.penerima + '.', id);
    }

    if (type === 'issue') {
      const a = String(b.alasan || '').trim().slice(0, 500);
      const base = a.split(' – ')[0];
      if (!ALASAN.includes(base)) throw new HttpError(400, 'Pilih alasan terlebih dahulu.');
      if (base === 'Lainnya' && a === 'Lainnya') throw new HttpError(400, 'Isi catatan jika memilih Lainnya.');
      await c.query("UPDATE documents SET stage='failed', status='Menunggu Penerimaan', lokasi=$2, alasan=$3 WHERE id=$1",
        [id, 'Dibawa kurir ' + d.kurir_nama + ' (belum diterima)', a]);
      await addHist(c, id, me, 'Belum berhasil diterima', a);
      await notifyUsers(c, await adminIds(c), 'Dokumen Belum Diterima', lb + ' belum berhasil diterima: ' + a, id);
    }

    if (type === 'confirm') {
      await c.query("UPDATE documents SET stage='done', status='Selesai', lokasi=$2, alasan='' WHERE id=$1", [id, 'Diterima oleh ' + d.penerima]);
      await addHist(c, id, me, 'Penerimaan dikonfirmasi', 'Dokumen fisik telah diterima penerima');
      await notifyUsers(c, await adminIds(c), 'Dokumen Berhasil Diterima', lb + ' dikonfirmasi diterima oleh ' + d.penerima + '.', id);
      await notifyUsers(c, [await kurirUser(c, d.kurir_id)], 'Dokumen Berhasil Diterima', lb + ' telah dikonfirmasi penerima.', id);
    }
    return { ok: true, id };
  });
}

/* ---------- Master data (Admin) ---------- */
/** Password awal acak untuk akun kurir baru (dulu selalu 'demo123' yang diketahui publik). */
const tempPassword = () => {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from({ length: 12 }, () => A[randomInt(A.length)]).join('');
};

export const nextMasterId = (pre: string, ids: string[], pad = 3) =>
  pre + String(Math.max(0, ...ids.filter(i => i.startsWith(pre)).map(i => +i.slice(pre.length).replace(/\D/g, '') || 0)) + 1).padStart(pad, '0');

type MKind = 'jenis' | 'kurir' | 'dept';
const MT: Record<MKind, { tbl: string; pre: string; pad: number }> = {
  jenis: { tbl: 'jenis_dokumen', pre: 'JD-', pad: 3 }, kurir: { tbl: 'kurirs', pre: 'KR-', pad: 3 }, dept: { tbl: 'departemen', pre: 'DEP-', pad: 2 },
};
/** Departemen kurir: wajib dari master departemen dan BUKAN Administrasi Korporat (ADM = peran Admin). */
async function kurirDept(c: any, deptId: string) {
  const d = (await c.query('SELECT id, kode, nama FROM departemen WHERE id=$1', [deptId])).rows[0];
  if (!d) throw new HttpError(400, 'Pilih departemen kurir dari daftar.');
  if (d.id === ADM_DEPT_ID) throw new HttpError(400, 'Pengguna Dept. Administrasi Korporat berperan Admin, bukan kurir. Pilih departemen lain.');
  return { id: d.id as string, label: deptLabel(d.nama, d.kode) };
}
function deptInput(b: any) {
  const nama = String(b.nama || '').trim().replace(/\s+/g, ' '), kode = String(b.kode || '').trim().toUpperCase();
  if (!nama) throw new HttpError(400, 'Nama departemen wajib diisi.');
  if (nama.length > 120) throw new HttpError(400, 'Nama departemen terlalu panjang.');
  if (kode && !/^[A-Z0-9]{2,6}$/.test(kode)) throw new HttpError(400, 'Singkatan 2–6 huruf/angka.');
  return { nama, kode: kode || null };
}

export async function masterCreate(kind: MKind, b: any) {
  // ID dibuat SERVER (bukan dari input pengguna): awalan + nomor urut berikutnya, di dalam transaksi yang dikunci
  // (advisory lock per tabel) sehingga dua admin yang menyimpan bersamaan tidak mendapat ID yang sama.
  const { tbl, pre, pad } = MT[kind];
  if (kind === 'dept') {
    const v = deptInput(b);
    return tx(async c => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['dots-master-' + tbl]);
      if ((await c.query('SELECT 1 FROM departemen WHERE lower(nama)=lower($1) OR (kode IS NOT NULL AND kode=$2)', [v.nama, v.kode])).rowCount)
        throw new HttpError(409, 'Nama atau singkatan departemen sudah ada.');
      const id = nextMasterId(pre, (await c.query('SELECT id FROM departemen')).rows.map((r: any) => r.id), pad);
      await c.query('INSERT INTO departemen(id,kode,nama) VALUES($1,$2,$3)', [id, v.kode, v.nama]);
      return { id };
    });
  }
  const nama = String(b.nama || '').trim(), hp = String(b.hp || '').trim();
  if (!nama) throw new HttpError(400, 'Nama wajib diisi.');
  if (kind === 'kurir' && !hp) throw new HttpError(400, 'No. HP wajib diisi.');
  if (nama.length > 120 || hp.length > 30) throw new HttpError(400, 'Data terlalu panjang.');
  return tx(async c => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['dots-master-' + tbl]);
    const ids: string[] = (await c.query(`SELECT id FROM ${tbl}`)).rows.map((r: any) => r.id);
    const id = nextMasterId(pre, ids, pad);
    if (kind === 'jenis') { await c.query('INSERT INTO jenis_dokumen(id,nama) VALUES($1,$2)', [id, nama]); return { id }; }
    const dept = await kurirDept(c, String(b.deptId || ''));
    await c.query('INSERT INTO kurirs(id,nama,hp) VALUES($1,$2,$3)', [id, nama, hp]);
    // akun login kurir otomatis (peran USER dengan fungsi KURIR) dengan password awal ACAK (ditampilkan sekali ke Admin)
    const username = 'kurir.' + id.toLowerCase(), pw = tempPassword();
    await c.query(`INSERT INTO users(id,username,password_hash,nama,role,status,dept,dept_id,hp,kurir_id) VALUES($1,$2,$3,$4,'kurir','TKO',$5,$6,$7,$8)`,
      ['kurir-' + id.toLowerCase(), username, await bcrypt.hash(pw, 12), nama, dept.label, dept.id, hp, id]);
    return { id, username, tempPassword: pw };
  });
}
export async function masterUpdate(kind: MKind, id: string, b: any) {
  if (kind === 'dept') {
    const v = deptInput(b);
    return tx(async c => {
      const old = (await c.query('SELECT * FROM departemen WHERE id=$1', [id])).rows[0];
      if (!old) throw new HttpError(404, 'Data tidak ditemukan.');
      if ((await c.query('SELECT 1 FROM departemen WHERE id<>$1 AND (lower(nama)=lower($2) OR (kode IS NOT NULL AND kode=$3))', [id, v.nama, v.kode])).rowCount)
        throw new HttpError(409, 'Nama atau singkatan departemen sudah ada.');
      await c.query('UPDATE departemen SET nama=$2, kode=$3 WHERE id=$1', [id, v.nama, v.kode]);
      // label teks ikut diperbarui agar UI & dokumen konsisten dengan relasi dept_id
      const lb = deptLabel(v.nama, v.kode), oldLb = deptLabel(old.nama, old.kode);
      await c.query('UPDATE users SET dept=$2 WHERE dept_id=$1', [id, lb]);
      await c.query('UPDATE employees SET dept=$2 WHERE dept_id=$1', [id, lb]);
      await c.query('UPDATE documents SET dept_tujuan=$2 WHERE dept_tujuan=$1', [oldLb, lb]);
      return { id };
    });
  }
  const nama = String(b.nama || '').trim(), hp = String(b.hp || '').trim();
  if (!nama) throw new HttpError(400, 'Nama wajib diisi.');
  if (nama.length > 120 || hp.length > 30) throw new HttpError(400, 'Data terlalu panjang.');
  if (kind === 'kurir' && !hp) throw new HttpError(400, 'No. HP wajib diisi.');
  return tx(async c => {
    const tbl = MT[kind].tbl;
    if (!(await c.query(`SELECT 1 FROM ${tbl} WHERE id=$1`, [id])).rowCount) throw new HttpError(404, 'Data tidak ditemukan.');
    if (kind === 'jenis') await c.query('UPDATE jenis_dokumen SET nama=$2 WHERE id=$1', [id, nama]);
    else {
      await c.query('UPDATE kurirs SET nama=$2, hp=$3 WHERE id=$1', [id, nama, hp]);
      await c.query('UPDATE users SET nama=$2, hp=$3 WHERE kurir_id=$1', [id, nama, hp]);
      if (b.deptId) { const d = await kurirDept(c, String(b.deptId)); await c.query("UPDATE users SET dept=$2, dept_id=$3 WHERE kurir_id=$1 AND role='kurir'", [id, d.label, d.id]); }
    }
    return { id };
  });
}
export async function masterDelete(kind: MKind, id: string) {
  return tx(async c => {
    if (kind === 'dept') {
      const n = (await c.query('SELECT (SELECT count(*) FROM users WHERE dept_id=$1) + (SELECT count(*) FROM employees WHERE dept_id=$1) AS n', [id])).rows[0].n;
      if (+n) throw new HttpError(409, 'Masih dipakai ' + n + ' pengguna/karyawan, tidak bisa dihapus.');
      if (id === ADM_DEPT_ID) throw new HttpError(409, 'Dept. Administrasi Korporat tidak boleh dihapus (dasar peran Admin).');
      await c.query('DELETE FROM departemen WHERE id=$1', [id]);
      return { id };
    }
    const col = kind === 'jenis' ? 'jenis_id' : 'kurir_id';
    const n = (await c.query(`SELECT count(*)::int AS n FROM documents WHERE ${col}=$1`, [id])).rows[0].n;
    if (n) throw new HttpError(409, 'Masih dipakai ' + n + ' dokumen, tidak bisa dihapus.');
    if (kind === 'jenis') await c.query('DELETE FROM jenis_dokumen WHERE id=$1', [id]);
    else {
      await c.query("DELETE FROM users WHERE kurir_id=$1 AND role='kurir'", [id]);
      await c.query('DELETE FROM kurirs WHERE id=$1', [id]);
    }
    return { id };
  });
}
