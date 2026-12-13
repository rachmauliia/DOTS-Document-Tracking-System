'use client';
import React, { useLayoutEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ic } from '../lib/icons';
import { useDots } from './ctx';
import { ACT, PAGES, PCT, SI, STAGE_IDX, STEPS, TC, canDo, isSec, late, rel, stCls } from '../lib/shared';
import type { Doc } from '../lib/types';

export const Badge = ({ d }: { d: Doc }) => <span className={`b ${stCls[d.status]}`}><i />{d.status}</span>;
export const Conf = ({ tipe }: { tipe: string }) => <span className={`b ${TC[tipe]}`}>{tipe === 'Rahasia' && ic('lock')}{tipe}</span>;
export const Empty = ({ t, s, i }: { t: string; s?: ReactNode; i?: string }) => (
  <div className="empty"><div className="eb">{ic(i || 'search')}</div><b>{t}</b>{s}</div>
);

export function Steps({ d, full }: { d: Doc; full?: boolean }) {
  const i = STAGE_IDX[d.stage];
  return (
    <ol className={`steps ${full ? 'full' : ''}`}>
      {STEPS.map((s, k) => (
        <li key={k} className={k < i ? 'dn' : k === i ? (d.stage === 'failed' ? 'bad' : 'cur') : ''}><i>{ic(SI[k])}</i>{s}</li>
      ))}
    </ol>
  );
}

export function Prog({ d }: { d: Doc }) {
  const p = PCT[d.stage] || 0;
  return <><div className="pc"><span>Progress</span><b>{p}%</b></div><div className="pb2"><i className={stCls[d.status]} style={{ width: p + '%' }} /></div></>;
}

/* tombol aksi per baris (Handover / Dashboard) */
export function RowBtns({ d, types }: { d: Doc; types: string[] }) {
  const { can, act } = useDots();
  return <>{types.filter(t => can(t, d)).map(t => (
    <button key={t} type="button" className={`rbtn ${ACT[t].v}`} title={ACT[t].t + ' – ' + d.id} aria-label={ACT[t].t + ' ' + d.id}
      onClick={e => { e.stopPropagation(); act(t, d.id); }}>{ic(ACT[t].ic)}<span>{ACT[t].btn}</span></button>
  ))}</>;
}
/* tombol Edit / Hapus di daftar registrasi */
export function RegActions({ d }: { d: Doc }) {
  const { me, delDoc } = useDots();
  const router = useRouter();
  if (!canDo('manage', d, me)) return null;
  return <>
    <button className="btn o sm" onClick={e => { e.stopPropagation(); router.push('/registration?edit=' + d.id); }}>{ic('edit')}Edit</button>
    <button className="btn o sm" onClick={e => { e.stopPropagation(); delDoc(d.id); }}>{ic('trash')}Hapus</button>
  </>;
}

export function DocCards({ docs, btns }: { docs: Doc[]; btns?: (d: Doc) => ReactNode }) {
  const { openDetail } = useDots();
  if (!docs.length) return <Empty t="Tidak ada dokumen" s={<span className="hint">Coba ubah kata kunci atau filter.</span>} />;
  return (
    <div className="dl">
      {docs.map(d => (
        <article key={d.id} className={`dc ${isSec(d) ? 'sec' : ''}`} onClick={() => openDetail(d.id)} tabIndex={0}
          onKeyDown={e => { if (e.key === 'Enter') openDetail(d.id); }}>
          <div className="dc-h"><span className="id">{d.id}</span><Conf tipe={d.tipe} /><Badge d={d} /></div>
          <h4>{d.nama}</h4>
          <p className="route">{ic('user')}{d.pengirim} {ic('arrow')} {d.penerima} · {d.deptTujuan}</p>
          <p className="route">{ic('pin')}{d.lokasi}</p>
          {d.kurir && <p className="route">{ic('truck')}Kurir: {d.kurir}</p>}
          {d.alasan && <p className="warnline">{ic('alert')}Belum diterima: {d.alasan}</p>}
          <Steps d={d} />
          <div className="dc-a">{btns?.(d)}<button className="btn o sm" onClick={e => { e.stopPropagation(); openDetail(d.id); }}>Lihat detail</button></div>
        </article>
      ))}
    </div>
  );
}

export function Pager({ n, lb, pg, setPg }: { n: number; lb?: string; pg: number; setPg: (n: number) => void }) {
  const { ps, setPs } = useDots();
  const pc = Math.max(1, Math.ceil(n / ps));
  const b = (l: string, p: number, x: boolean) => <button className="pgb" disabled={x} onClick={() => setPg(p)}>{l}</button>;
  return (
    <div className="pgr">
      <span className="hint">{n} {lb || 'dokumen'}</span>
      <span>Rows per page <select className="sel" value={ps} onChange={e => { setPs(+e.target.value); setPg(1); }}>{[5, 10, 20, 50].map(x => <option key={x} value={x}>{x}</option>)}</select></span>
      <span>Page {pg} of {pc}</span>
      <span>{b('«', 1, pg < 2)}{b('‹', pg - 1, pg < 2)}{b('›', pg + 1, pg >= pc)}{b('»', pc, pg >= pc)}</span>
    </div>
  );
}

export function ViewToggle({ onChange }: { onChange?: () => void }) {
  const { view, setView } = useDots();
  return (
    <div className="vt">
      {([['table', 'Table', 'table'], ['list', 'List', 'list'], ['card', 'Cards', 'cards']] as const).map(v => (
        <button key={v[0]} className={view === v[0] ? 'on' : ''} title={v[1]} aria-label={v[1]} onClick={() => { setView(v[0]); onChange?.(); }}>{ic(v[2])}</button>
      ))}
    </div>
  );
}

/* tabel / list / kartu dokumen dengan paging */
export function DocsView({ D, btns, crud, pg, setPg }: { D: Doc[]; btns?: ((d: Doc) => ReactNode) | null; crud?: boolean; pg: number; setPg: (n: number) => void }) {
  const { ps, view, openDetail } = useDots();
  const n = D.length;
  if (!n) return <Empty t="Tidak ada dokumen" s={<span className="hint">Coba ubah kata kunci atau filter.</span>} />;
  const pc = Math.ceil(n / ps), page = Math.min(Math.max(1, pg), pc), L = D.slice((page - 1) * ps, page * ps);
  const act = (d: Doc) => (
    <div className="ra">{btns?.(d)}{crud && <RegActions d={d} />}
      <button type="button" className="ia" title="Lihat detail" aria-label={'Lihat detail ' + d.id} onClick={e => { e.stopPropagation(); openDetail(d.id); }}>{ic('eye')}</button></div>
  );
  let h: ReactNode;
  if (view === 'card') h = <DocCards docs={L} btns={crud ? (d => <RegActions d={d} />) : btns || undefined} />;
  else if (view === 'list') h = L.map(d => (
    <div key={d.id} className="lr" onClick={() => openDetail(d.id)}>
      <div style={{ flex: 1, minWidth: 200 }}><p><span className="id">{d.id}</span> <b>{d.nama}</b></p>
        <small className="hint">{d.jenis || '-'} · {d.pengirim} → {d.penerima} · {d.lokasi}</small></div>
      <Badge d={d} />{act(d)}
    </div>
  ));
  else h = (
    <div className="tw"><table className="tb tbm"><thead><tr><th>No</th><th>ID</th><th>Nama Dokumen</th><th>Jenis</th><th>Penerima</th><th>Kurir</th><th>Status</th><th>Update</th><th>Progress</th><th>Aksi</th></tr></thead>
      <tbody>{L.map((d, i) => (
        <tr key={d.id} onClick={() => openDetail(d.id)}>
          <td data-l="No"><div className="cv">{(page - 1) * ps + i + 1}</div></td>
          <td data-l="ID"><div className="cv"><span className="id">{d.id}</span></div></td>
          <td data-l="Dokumen"><div className="cv"><b>{d.nama}</b><br /><small className="hint">{d.pengirim}</small></div></td>
          <td data-l="Jenis"><div className="cv">{d.jenis || '-'}<br /><Conf tipe={d.tipe} /></div></td>
          <td data-l="Penerima"><div className="cv">{d.penerima}<br /><small className="hint">{d.deptTujuan}</small></div></td>
          <td data-l="Kurir"><div className="cv">{d.kurir ? <>{d.kurir}<br /><small className="hint">{d.kurirId}</small></> : <span className="hint">Belum ada</span>}</div></td>
          <td data-l="Status"><div className="cv"><Badge d={d} /></div></td>
          <td data-l="Update"><div className="cv"><span className="b ok">{rel(d.upd)}</span></div></td>
          <td data-l="Progress"><div className="cv"><Prog d={d} /></div></td>
          <td data-l="Aksi"><div className="cv">{act(d)}</div></td>
        </tr>))}</tbody></table></div>
  );
  return <>{h}<Pager n={n} pg={page} setPg={setPg} /></>;
}

/* filter daftar dokumen (Tracking & Handover) */
export function useDocFilters(initialStatus = '') {
  const [q, setQ] = useState(''), [f, setF] = useState(initialStatus), [jf, setJf] = useState(''), [kf, setKf] = useState(''), [pg, setPg] = useState(1);
  const apply = (D: Doc[]) => {
    const ql = q.toLowerCase();
    return D.filter(d => (!f || (f === 'Terlambat' ? late(d) : d.status === f)) && (!jf || d.jenisId === jf) && (!kf || d.kurirId === kf) &&
      (!ql || [d.id, d.nama, d.pengirim, d.penerima, d.jenis, d.kurir, d.status].some(v => String(v || '').toLowerCase().includes(ql))));
  };
  return { q, setQ, f, setF, jf, setJf, kf, setKf, pg, setPg, apply };
}
export function Tbar({ F }: { F: ReturnType<typeof useDocFilters> }) {
  const { me, st } = useDots();
  const adm = me.role === 'admin';
  return (
    <div className="tbr">
      <label className="sbar tsb">{ic('search')}<input placeholder="Cari dokumen..." value={F.q} onChange={e => { F.setQ(e.target.value); F.setPg(1); }} aria-label="Cari" /></label>
      <div className="flt">
        <select aria-label="Status" value={F.f} onChange={e => { F.setF(e.target.value); F.setPg(1); }}>
          <option value="">Semua Status</option>{['Dokumen Didaftarkan', 'Menunggu Penerimaan', 'Dalam Perjalanan', 'Selesai', 'Terlambat'].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label="Jenis" value={F.jf} onChange={e => { F.setJf(e.target.value); F.setPg(1); }}>
          <option value="">Semua Jenis</option>{st.jenis.map(j => <option key={j.id} value={j.id}>{j.nama}</option>)}
        </select>
        {adm && <select aria-label="Kurir" value={F.kf} onChange={e => { F.setKf(e.target.value); F.setPg(1); }}>
          <option value="">Semua Kurir</option>{st.kurirs.map(k => <option key={k.id} value={k.id}>{k.nama}</option>)}
        </select>}
      </div>
      <ViewToggle />
    </div>
  );
}

export function PageHeader({ page, actions }: { page: string; actions?: ReactNode }) {
  const p = PAGES[page];
  return (
    <div className="xh"><div className="hic">{ic(page)}</div><div><h1>{p.title}</h1><p className="sub">{p.sub}</p></div><div className="xa">{actions}</div></div>
  );
}

export function Chead({ i, t, s, r }: { i: string; t: string; s: string; r?: ReactNode }) {
  return <div className="ch"><span className="ch-i">{ic(i)}</span><div className="ch-t"><h3>{t}</h3><small>{s}</small></div>{r}</div>;
}

export interface ScardO { l: string; v: ReactNode; i: string; k?: string; c: string; p: number; on?: () => void; sel?: boolean }
export function Ovw({ items }: { items: ScardO[] }) {
  return <div className="ovw">{items.map((o, idx) => {
    const inner = <>
      <span className="sc-h"><span className="sc-l">{o.l}</span><span className="sc-i">{ic(o.i)}</span></span>
      <span className="sc-v">{o.v}</span>
      <span className="sc-f" style={{ display: 'block' }}><span className="sc-c"><span>{o.c}</span><b>{o.p}%</b></span>
        <span className="pb2" style={{ display: 'block' }}><i style={{ display: 'block', width: o.p + '%' }} /></span></span></>;
    const cls = `sc ${o.k || 'main'} ${o.sel ? 'on' : ''}`;
    return o.on ? <button key={idx} type="button" className={cls} onClick={o.on}>{inner}</button> : <div key={idx} className={cls}>{inner}</div>;
  })}</div>;
}

/** Tombol kembali seragam di seluruh DOTS: ikon panah tebal 20 px, area sentuh ≥44×44 px, state hover/active/focus. */
export function BackBtn({ onClick, label = 'Back', className = '' }: { onClick: () => void; label?: string; className?: string }) {
  return (
    <button type="button" className={`bk ${className}`} onClick={onClick} aria-label={label === 'Back' ? 'Kembali' : label}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6" /></svg>
      <span>{label}</span>
    </button>
  );
}

/**
 * Posisi daftar dropdown (combobox) agar tidak keluar layar: buka ke bawah bila cukup ruang, ke atas bila tidak,
 * dan tinggi maksimum disesuaikan dengan area yang terlihat (memperhitungkan keyboard virtual lewat visualViewport).
 */
export function useDropFit(anchor: React.RefObject<HTMLElement | null>, open: boolean, want = 280) {
  const [fit, setFit] = useState<{ up: boolean; max: number }>({ up: false, max: want });
  useLayoutEffect(() => {
    if (!open) return;
    const calc = () => {
      const el = anchor.current; if (!el) return;
      const r = el.getBoundingClientRect(), vv = window.visualViewport, vh = vv ? vv.height + vv.offsetTop : window.innerHeight;
      const top = (document.querySelector('.nav') as HTMLElement | null)?.getBoundingClientRect().bottom || 0;
      const below = vh - r.bottom - 12, above = r.top - Math.max(top, 0) - 12;
      const up = below < Math.min(want, 200) && above > below;
      setFit({ up, max: Math.max(120, Math.min(want, up ? above : below)) });
    };
    calc();
    window.addEventListener('resize', calc); window.addEventListener('scroll', calc, true); window.visualViewport?.addEventListener('resize', calc);
    return () => { window.removeEventListener('resize', calc); window.removeEventListener('scroll', calc, true); window.visualViewport?.removeEventListener('resize', calc); };
  }, [open, anchor, want]);
  return { className: 'cbl' + (fit.up ? ' up' : ''), style: { maxHeight: fit.max } as React.CSSProperties };
}
