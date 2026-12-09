'use client';
import React, { useState } from 'react';
import { ic } from '../../lib/icons';
import { useDots } from '../ctx';
import { Empty, PageHeader, Pager, ViewToggle } from '../ui';
import { AC, HJ_L, HP_L, RL, eic, evts, fdl, hms, jn } from '../../lib/shared';
import { exportRows, makePdf, makeXlsx, saveBlob, stamp } from '../../lib/export';

export default function HistoryPage() {
  const { me, docs, openDetail, toast, view, ps } = useDots();
  const [q, setQ] = useState(''), [hp, setHp] = useState(''), [hj, setHj] = useState(''), [pg, setPg] = useState(1);
  const ql = q.toLowerCase(), age = (e: { t: string }) => (Date.now() - new Date(e.t).getTime()) / 864e5;
  const E = evts(docs).filter(e => (!ql || [e.id, e.nama, e.aksi, e.oleh].some(v => v.toLowerCase().includes(ql))) && (!hj || jn(e.aksi) === hj) &&
    (hp === '' || (hp === '1' ? new Date(e.t).toDateString() === new Date().toDateString() : age(e) <= +hp)));

  const exportHist = (kind: 'pdf' | 'xlsx') => {
    const rows = exportRows(E);
    if (!rows.length) return toast('Tidak ada riwayat untuk diekspor. Ubah pencarian atau filter.', 'err');
    try {
      if (kind === 'pdf') {
        const filters: string[] = []; if (hp !== '') filters.push('Periode: ' + HP_L[hp]); if (hj) filters.push('Aktivitas: ' + HJ_L[hj]); if (q.trim()) filters.push('Pencarian: "' + q.trim() + '"');
        saveBlob(makePdf(rows, { nama: me.nama, peran: RL[me.role], filters }), 'DOTS-Riwayat-' + stamp() + '.pdf');
      } else saveBlob(makeXlsx(rows), 'DOTS-Riwayat-' + stamp() + '.xlsx');
      toast('Riwayat (' + rows.length + ' aktivitas) diekspor ke ' + (kind === 'pdf' ? 'PDF' : 'Excel') + '.');
    } catch (e) { console.error(e); toast('Ekspor gagal. Coba lagi.', 'err'); }
  };

  const n = E.length, pc = Math.max(1, Math.ceil(n / ps)), page = Math.min(Math.max(1, pg), pc), L = E.slice((page - 1) * ps, page * ps);
  const evi = (e: (typeof E)[number]) => [e.wajah, e.foto].filter(Boolean).map((s, i) => <img key={i} className="th" src={s as string} alt="Bukti" />);
  const bg = (e: (typeof E)[number]) => <span className={`b ${AC[jn(e.aksi)]}`}>{ic(eic(e.aksi))}{e.aksi}</span>;
  let h: React.ReactNode;
  if (!n) h = <Empty t="Belum ada riwayat" s={<span className="hint">Tidak ada aktivitas yang sesuai pencarian atau filter.</span>} i="history" />;
  else {
    let list: React.ReactNode;
    if (view === 'card') list = <div className="dl">{L.map((e, i) => (
      <article key={i} className="dc" onClick={() => openDetail(e.id)} tabIndex={0} onKeyDown={x => { if (x.key === 'Enter') openDetail(e.id); }}>
        <div className="dc-h"><span className="id">{e.id}</span>{bg(e)}</div><h4>{e.nama}</h4><p className="route">{e.ket}</p>
        <p className="route">{ic('user')}{e.oleh} · {e.peran}</p><p className="route">{ic('clock')}{fdl(e.t)} · {hms(e.t)}</p>
        {evi(e).length > 0 && <div style={{ marginTop: 8 }}>{evi(e)}</div>}
      </article>))}</div>;
    else if (view === 'list') list = L.map((e, i) => (
      <div key={i} className="lr" onClick={() => openDetail(e.id)}>
        <div style={{ flex: 1, minWidth: 220 }}><p><span className="id">{e.id}</span> <b>{e.nama}</b></p><small className="hint">{e.ket} · {e.oleh} ({e.peran}) · {fdl(e.t)}, {hms(e.t)}</small></div>{bg(e)}{evi(e)}
      </div>));
    else list = (
      <div className="tw"><table className="tb tbm"><thead><tr><th>Tanggal</th><th>Aktivitas</th><th>Dokumen</th><th>Oleh</th><th>Bukti</th></tr></thead>
        <tbody>{L.map((e, i) => (
          <tr key={i} onClick={() => openDetail(e.id)}>
            <td data-l="Tanggal"><div className="cv"><b>{fdl(e.t)}</b><br /><small className="hint">{hms(e.t)}</small></div></td>
            <td data-l="Aktivitas"><div className="cv">{bg(e)}<br /><small className="hint">{e.ket}</small></div></td>
            <td data-l="Dokumen"><div className="cv"><span className="id">{e.id}</span><br /><small>{e.nama}</small></div></td>
            <td data-l="Oleh"><div className="cv">{e.oleh}<br /><small className="hint">{e.peran}</small></div></td>
            <td data-l="Bukti"><div className="cv">{evi(e).length ? evi(e) : <span className="hint">-</span>}</div></td>
          </tr>))}</tbody></table></div>
    );
    h = <>{list}<Pager n={n} lb="aktivitas" pg={page} setPg={setPg} /></>;
  }
  const o = (v: string, l: string) => <option key={v} value={v}>{l}</option>;
  return (
    <>
      <PageHeader page="history" />
      <div className="tbr">
        <label className="sbar tsb">{ic('search')}<input placeholder="Cari ID, dokumen, aktivitas, pengguna..." value={q} onChange={e => { setQ(e.target.value); setPg(1); }} aria-label="Cari" /></label>
        <div className="flt">
          <select aria-label="Periode" value={hp} onChange={e => { setHp(e.target.value); setPg(1); }}>{o('', 'Semua tanggal')}{o('1', 'Hari ini')}{o('7', '7 hari terakhir')}{o('30', '30 hari terakhir')}</select>
          <select aria-label="Jenis aktivitas" value={hj} onChange={e => { setHj(e.target.value); setPg(1); }}>{o('', 'Semua aktivitas')}{Object.keys(HJ_L).map(k => o(k, HJ_L[k]))}</select>
        </div>
        <div className="exb"><button className="btn o sm" onClick={() => exportHist('pdf')}>{ic('pdf')}PDF</button><button className="btn o sm" onClick={() => exportHist('xlsx')}>{ic('xls')}Excel</button></div>
        <ViewToggle onChange={() => setPg(1)} />
      </div>
      <div id="list">{h}</div>
    </>
  );
}
