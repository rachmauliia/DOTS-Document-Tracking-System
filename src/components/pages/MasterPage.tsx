'use client';
import React, { useState } from 'react';
import { ic } from '../../lib/icons';
import { useDots } from '../ctx';
import { Empty, PageHeader } from '../ui';

const MC: Record<string, { api: string; t: string; add: string; pre: string; cols: string[][] }> = {
  mjenis: { api: 'jenis', t: 'Jenis Dokumen', add: 'Tambah Jenis', pre: 'JD-', cols: [['id', 'ID Jenis'], ['nama', 'Nama Jenis Dokumen']] },
  mkurir: { api: 'kurir', t: 'Kurir', add: 'Tambah Kurir', pre: 'KR-', cols: [['id', 'Nomor ID'], ['nama', 'Nama Kurir'], ['hp', 'No. HP']] },
};

export default function MasterPage({ kind }: { kind: 'mjenis' | 'mkurir' }) {
  const { st, docs, askReview, api, refresh, toast, closeModal } = useDots();
  const c = MC[kind], L = (kind === 'mjenis' ? st.jenis : st.kurirs) as unknown as Record<string, string>[];
  const [m, setM] = useState<{ edit: string | null; v: Record<string, string> } | null>(null), [e, setE] = useState<Record<string, string>>({});
  const used = (id: string) => docs.filter(d => (kind === 'mjenis' ? d.jenisId : d.kurirId) === id).length;
  const nextM = (): string => c.pre + String(Math.max(0, ...L.map(x => +x.id.replace(/\D/g, '') || 0)) + 1).padStart(3, '0');

  const check = () => {
    if (!m) return;
    const v: Record<string, string> = {}, er: Record<string, string> = {};
    c.cols.forEach(([k]) => { v[k] = (m.v[k] ?? '').trim(); });
    v.id = m.edit || nextM(); // ID dibuat sistem; nilai final ditetapkan server saat disimpan
    if (!v.nama) er.nama = 'Nama wajib diisi.';
    if ('hp' in v && !v.hp) er.hp = 'No. HP wajib diisi.';
    setE(er); setM({ ...m, v }); if (Object.keys(er).length) return;
    askReview({
      title: (m.edit ? 'Ubah ' : 'Tambah ') + c.t, desc: 'Periksa data sebelum disimpan.', rows: c.cols.map(([k, l]) => [l, v[k]] as [string, string]), okLabel: 'Simpan',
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
    const n = used(id); if (n) return toast('Masih dipakai ' + n + ' dokumen, tidak bisa dihapus.', 'err');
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
            <div key={k} className={`f ${e[k] ? 'bad' : ''}`}><label>{l}{k === 'id' ? null : <> <span className="req">*</span></>}</label>
              {k === 'id' ? <input value={m.edit || nextM()} readOnly aria-readonly="true" tabIndex={-1} className="gray mono" />
                : <input value={m.v[k] ?? ''} onChange={x => setM({ ...m, v: { ...m.v, [k]: x.target.value } })} />}
              {e[k] && <div className="err">{e[k]}</div>}</div>))}</div>
          <div className="fbar"><button className="btn o" onClick={() => setM(null)}>Batal</button><button className="btn" onClick={check}>Simpan{ic('arrow')}</button></div></div>
      )}
      <div className="tw"><table className="tb tbm"><thead><tr><th>No</th>{c.cols.map(x => <th key={x[0]}>{x[1]}</th>)}<th>Dipakai</th><th>Aksi</th></tr></thead>
        <tbody>{L.map((x, i) => (
          <tr key={x.id} style={{ cursor: 'default' }}><td data-l="No">{i + 1}</td>
            {c.cols.map(([k, l]) => <td key={k} data-l={l}><div className="cv">{k === 'id' ? <span className="id">{x[k]}</span> : x[k]}</div></td>)}
            <td data-l="Dipakai"><div className="cv">{used(x.id)} dokumen</div></td>
            <td data-l="Aksi"><div className="cv"><div className="ra">
              <button className="ia" title="Ubah" onClick={() => { setE({}); setM({ edit: x.id, v: { ...x } }); }}>{ic('edit')}</button>
              <button className="ia r" title="Hapus" onClick={() => del(x.id)}>{ic('trash')}</button></div></div></td></tr>))}</tbody></table></div>
      {L.length ? null : <Empty t="Belum ada data" />}
      <p className="hint" style={{ marginTop: 12 }}>{kind === 'mjenis' ? 'Kerahasiaan dokumen (Umum/Rahasia) dipilih pada form registrasi.' : 'Akun kurir terhubung lewat Nomor ID. Kurir hanya melihat dokumen yang ditugaskan dengan ID-nya. Akun login dibuat otomatis (username kurir.<nomor-id>, password awal demo123).'}</p>
    </>
  );
}
