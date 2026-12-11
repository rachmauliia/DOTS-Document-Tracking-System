'use client';
import React, { useState } from 'react';
import { ic } from '../../lib/icons';
import { useDots } from '../ctx';
import { Badge, Empty, PageHeader, Prog } from '../ui';
import { Donut } from '../charts';
import type { Doc } from '../../lib/types';

export default function ReportPage() {
  const { docs, st } = useDots();
  const [rp, setRp] = useState('30'), [rt, setRt] = useState('dok');
  const R = +rp, D = docs.filter(d => !R || Date.now() - new Date(d.dibuat).getTime() <= R * 864e5), J = st.jenis, K = st.kurirs;
  const n = (f: (d: Doc) => boolean) => D.filter(f).length;
  const pal = ['#F43F5E', '#F59E0B', '#10B981', '#8B5CF6', '#EC4899'];
  const jc = J.map((j, i) => [j.nama, n(d => d.jenisId === j.id), pal[i % 5]] as [string, number, string]), mx = Math.max(1, ...jc.map(x => x[1]));
  const cs = ([['Dokumen Didaftarkan', 'var(--s-reg)'], ['Menunggu Penerimaan', '#F59E0B'], ['Dalam Perjalanan', 'var(--s-go)'], ['Selesai', '#10B981']] as [string, string][])
    .map(s => [s[0], n(d => d.status === s[0]), s[1]] as [string, number, string]);
  const tr = (key: any, a: React.ReactNode[]) => <tr key={key} style={{ cursor: 'default' }}>{a.map((x, i) => <td key={i}>{x}</td>)}</tr>;
  const th = (a: string[]) => <thead><tr>{a.map(x => <th key={x}>{x}</th>)}</tr></thead>;
  let tb: React.ReactNode;
  if (rt === 'kurir') tb = <>{th(['No', 'Nomor ID', 'Kurir', 'Total', 'Diantar', 'Selesai', 'Progress'])}<tbody>{K.map((k, i) => {
    const t = n(d => d.kurirId === k.id), s = n(d => d.kurirId === k.id && d.stage === 'done'), p = t ? Math.round(s / t * 100) : 0;
    return tr(k.id, [i + 1, <span key="id" className="id">{k.id}</span>, k.nama, t, n(d => d.kurirId === k.id && ['transit', 'failed', 'delivered'].includes(d.stage)), s,
      <><div className="pc"><span>↗ Selesai</span><b>{p}%</b></div><div className="pb2"><i style={{ width: p + '%' }} /></div></>]);
  })}</tbody></>;
  else if (rt === 'jenis') tb = <>{th(['No', 'ID', 'Jenis', 'Total', 'Selesai'])}<tbody>{J.map((j, i) => tr(j.id, [i + 1, <span key="id" className="id">{j.id}</span>, j.nama, n(d => d.jenisId === j.id), n(d => d.jenisId === j.id && d.stage === 'done')]))}</tbody></>;
  else tb = <>{th(['No', 'ID', 'Nama Dokumen', 'Jenis', 'Kurir', 'Status', 'Progress'])}<tbody>{D.map((d, i) => tr(d.id, [i + 1, <span key="id" className="id">{d.id}</span>, d.nama, d.jenis || '-', d.kurir || '-', <Badge key="st" d={d} />, <Prog key="pg" d={d} />]))}</tbody></>;
  const o = (v: string, l: string) => <option key={v} value={v}>{l}</option>;
  return (
    <>
      <PageHeader page="report" actions={<label className="rsel"><span>Periode</span><select value={rp} onChange={e => setRp(e.target.value)}>{o('7', '7 hari')}{o('30', '30 hari')}{o('90', '90 hari')}{o('0', 'Semua')}</select></label>} />
      <div className="rp">
        <div className="card"><h3>Overview Jenis Dokumen</h3>
          <div className="jbs">{jc.map(x => <div className="jb" key={x[0]}><div className="jh"><span><i style={{ background: x[2] }} />{x[0]}</span><b>{x[1]}</b></div><div className="jt"><i style={{ width: x[1] / mx * 100 + '%', background: x[2] }} /></div></div>)}</div></div>
        <div className="card"><h3>Overview Status</h3><Donut items={cs} unit="dokumen" label="Distribusi dokumen" /></div>
      </div>
      <div className="sgw"><div><b>Rincian Report</b><div className="hint">Data sesuai periode yang dipilih</div></div>
        <div className="sg">{([['dok', 'Dokumen', 'doc'], ['kurir', 'Kurir', 'mkurir'], ['jenis', 'Jenis', 'mjenis']] as const).map(t => <button key={t[0]} className={rt === t[0] ? 'on' : ''} onClick={() => setRt(t[0])}>{ic(t[2])}{t[1]}</button>)}</div></div>
      <div className="tw"><table className="tb">{tb}</table></div>
      {D.length || rt !== 'dok' ? null : <Empty t="Tidak ada dokumen pada periode ini" />}
    </>
  );
}
