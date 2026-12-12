'use client';
import React, { useState } from 'react';
import { ic } from '../../lib/icons';
import { useDots } from '../ctx';
import { Empty, PageHeader } from '../ui';
import { ADM_DEPT_ID } from '../../lib/shared';
import type { Dept } from '../../lib/types';

/** Pilihan departemen yang bisa dicari (35 nama panjang tetap terbaca utuh). */
export function DeptPicker({ value, opts, onPick, id, placeholder = 'Cari departemen atau singkatan' }: { value: string; opts: Dept[]; onPick: (id: string) => void; id?: string; placeholder?: string }) {
  const cur = opts.find(d => d.id === value);
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [hi, setHi] = useState(0);
  const text = open ? q : cur?.label || '';
  const k = q.trim().toLowerCase(), L = opts.filter(d => !k || d.label.toLowerCase().includes(k) || d.id.toLowerCase().includes(k));
  const pick = (d: Dept) => { onPick(d.id); setOpen(false); setQ(''); };
  const lb = (id || 'dpk') + '-list';
  return (
    <div className="cb dpk">
      <input id={id} role="combobox" aria-expanded={open} aria-controls={lb} aria-autocomplete="list" value={text} placeholder={placeholder} autoComplete="off"
        onFocus={() => { setOpen(true); setQ(''); setHi(0); }} onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={x => { setQ(x.target.value); setOpen(true); setHi(0); }}
        onKeyDown={x => { if (x.key === 'ArrowDown') { x.preventDefault(); setHi(h => Math.min(h + 1, L.length - 1)); } else if (x.key === 'ArrowUp') { x.preventDefault(); setHi(h => Math.max(h - 1, 0)); } else if (x.key === 'Enter' && open && L[hi]) { x.preventDefault(); pick(L[hi]); } else if (x.key === 'Escape') setOpen(false); }} />
      {open && <ul className="cbl" id={lb} role="listbox">{L.length ? L.map((d, i) => <li key={d.id} role="option" aria-selected={d.id === value} className={i === hi ? 'hi' : ''} onMouseDown={() => pick(d)}>{d.label}<small>{d.id}</small></li>)
        : <li className="none">Departemen tidak ditemukan</li>}</ul>}
    </div>
  );
}

// cols: [kunci, label, opsional?]. Kunci 'deptId' = pilihan departemen (searchable), 'kode' = singkatan opsional.
const MC: Record<string, { api: string; t: string; add: string; pre: string; pad: number; cols: [string, string, boolean?][] }> = {
  mjenis: { api: 'jenis', t: 'Jenis Dokumen', add: 'Tambah Jenis', pre: 'JD-', pad: 3, cols: [['id', 'ID Jenis'], ['nama', 'Nama Jenis Dokumen']] },
  mkurir: { api: 'kurir', t: 'Kurir', add: 'Tambah Kurir', pre: 'KR-', pad: 3, cols: [['id', 'Nomor ID'], ['nama', 'Nama Kurir'], ['hp', 'No. HP'], ['deptId', 'Departemen']] },
  mdept: { api: 'dept', t: 'Departemen', add: 'Tambah Departemen', pre: 'DEP-', pad: 2, cols: [['id', 'ID'], ['kode', 'Singkatan', true], ['nama', 'Nama Departemen']] },
};

export default function MasterPage({ kind }: { kind: 'mjenis' | 'mkurir' | 'mdept' }) {
  const { st, docs, askReview, api, refresh, toast, closeModal } = useDots();
  const c = MC[kind], L = (kind === 'mjenis' ? st.jenis : kind === 'mkurir' ? st.kurirs : st.depts) as unknown as Record<string, string>[];
  const deptOpts = st.depts.filter(d => d.id !== ADM_DEPT_ID); // ADM berperan Admin → tidak bisa jadi kurir
  const show = (x: Record<string, string>, k: string) => k === 'deptId' ? (x.dept || '-') : k === 'kode' ? (x.kode || '-') : x[k];
  const [m, setM] = useState<{ edit: string | null; v: Record<string, string> } | null>(null), [e, setE] = useState<Record<string, string>>({});
  const used = (id: string) => kind === 'mdept' ? Number((L.find(x => x.id === id) as any)?.n || 0) : docs.filter(d => (kind === 'mjenis' ? d.jenisId : d.kurirId) === id).length;
  const usedL = (n: number) => kind === 'mdept' ? n + ' orang' : n + ' dokumen';
  const nextM = (): string => c.pre + String(Math.max(0, ...L.map(x => +x.id.replace(/\D/g, '') || 0)) + 1).padStart(c.pad, '0');

  const check = () => {
    if (!m) return;
    const v: Record<string, string> = {}, er: Record<string, string> = {};
    c.cols.forEach(([k]) => { v[k] = (m.v[k] ?? '').trim(); });
    v.id = m.edit || nextM(); // ID dibuat sistem; nilai final ditetapkan server saat disimpan
    if (!v.nama) er.nama = 'Nama wajib diisi.';
    if ('deptId' in v && !v.deptId) er.deptId = 'Pilih departemen kurir.';
    if (v.kode && !/^[A-Za-z0-9]{2,6}$/.test(v.kode)) er.kode = 'Singkatan 2–6 huruf/angka.';
    if ('hp' in v && !v.hp) er.hp = 'No. HP wajib diisi.';
    setE(er); setM({ ...m, v }); if (Object.keys(er).length) return;
    askReview({
      title: (m.edit ? 'Ubah ' : 'Tambah ') + c.t, desc: 'Periksa data sebelum disimpan.', rows: c.cols.map(([k, l]) => [l, k === 'deptId' ? (st.depts.find(d => d.id === v[k])?.label || '-') : (v[k] || '-')] as [string, string]), okLabel: 'Simpan',
      okFn: async () => {
        try {
          const { id: _id, ...body } = v; void _id;
          const out = m.edit ? await api('PATCH', `/api/master/${c.api}/${m.edit}`, body) : await api('POST', `/api/master/${c.api}`, body);
          setM(null); closeModal(); await refresh(); toast(c.t + ' ' + (out?.id || v.id) + ' disimpan.');
          if (out?.tempPassword) askReview({
            title: 'Akun kurir dibuat', desc: 'Catat dan berikan password awal ini kepada kurir secara langsung. Password tidak akan ditampilkan lagi.',
            rows: [['Username', <b key="v" className="mono">{out.username}</b>], ['Password awal', <b key="v" className="mono">{out.tempPassword}</b>]],
            okLabel: 'Sudah dicatat', okFn: closeModal, backFn: closeModal,
          });
        } catch (er2: any) { closeModal(); toast(er2.message, 'err'); }
      },
    });
  };
  const del = (id: string) => {
    const n = used(id); if (n) return toast('Masih dipakai ' + usedL(n) + ', tidak bisa dihapus.', 'err');
    askReview({
      title: 'Hapus ' + c.t, desc: 'Data dihapus permanen.', rows: [['ID', id]], okLabel: 'Ya, hapus',
      okFn: async () => { try { await api('DELETE', `/api/master/${c.api}/${id}`); closeModal(); await refresh(); toast('Data dihapus.'); } catch (er: any) { closeModal(); toast(er.message, 'err'); } },
    });
  };
  return (
    <>
      <PageHeader page={kind} actions={<button className="btn" onClick={() => { setE({}); setM({ edit: null, v: { id: nextM() } }); }}>{ic('plus')}{c.add}</button>} />
      {m && (
        <div className="card"><div className="mh"><h3>{ic(kind)}{m.edit ? 'Ubah' : 'Tambah'} {c.t}</h3><button className="x" onClick={() => setM(null)} aria-label="Tutup">{ic('x')}</button></div>
          <div className="form">{c.cols.map(([k, l]) => (
            <div key={k} className={`f ${e[k] ? 'bad' : ''} ${k === 'nama' && kind === 'mdept' ? 'full' : ''}`}><label>{l}{k === 'id' || c.cols.find(x => x[0] === k)?.[2] ? null : <> <span className="req">*</span></>}</label>
              {k === 'id' ? <input value={m.edit || nextM()} readOnly aria-readonly="true" tabIndex={-1} className="gray mono" />
                : k === 'deptId' ? <DeptPicker value={m.v[k] ?? ''} opts={deptOpts} onPick={id => setM({ ...m, v: { ...m.v, deptId: id } })} />
                : <input value={m.v[k] ?? ''} maxLength={k === 'kode' ? 6 : 120} onChange={x => setM({ ...m, v: { ...m.v, [k]: x.target.value } })} />}
              {e[k] && <div className="err">{e[k]}</div>}</div>))}</div>
          <div className="fbar"><button className="btn o" onClick={() => setM(null)}>Batal</button><button className="btn" onClick={check}>Simpan{ic('arrow')}</button></div></div>
      )}
      <div className="tw"><table className="tb tbm"><thead><tr><th>No</th>{c.cols.map(x => <th key={x[0]}>{x[1]}</th>)}<th>Dipakai</th><th>Aksi</th></tr></thead>
        <tbody>{L.map((x, i) => (
          <tr key={x.id} style={{ cursor: 'default' }}><td data-l="No">{i + 1}</td>
            {c.cols.map(([k, l]) => <td key={k} data-l={l}><div className={`cv ${k === 'nama' || k === 'deptId' ? 'wrap' : ''}`}>{k === 'id' ? <span className="id">{x[k]}</span> : show(x, k)}</div></td>)}
            <td data-l="Dipakai"><div className="cv">{usedL(used(x.id))}</div></td>
            <td data-l="Aksi"><div className="cv"><div className="ra">
              <button className="ia" title="Ubah" aria-label={'Ubah ' + x.id} onClick={() => { setE({}); setM({ edit: x.id, v: { ...x } }); }}>{ic('edit')}</button>
              <button className="ia r" title="Hapus" aria-label={'Hapus ' + x.id} onClick={() => del(x.id)}>{ic('trash')}</button></div></div></td></tr>))}</tbody></table></div>
      {L.length ? null : <Empty t="Belum ada data" />}
    </>
  );
}
