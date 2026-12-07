'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useDots } from './ctx';
import { evts } from '../lib/shared';
import type { Doc } from '../lib/types';

const SR: [RegExp, string, string, number][] = [
  [/didaftarkan/, 'Registrasi', 'var(--c1)', 5],
  [/Diserahkan ke penerima/, 'Penyerahan', 'var(--c2)', 3.5],
  [/dikonfirmasi/, 'Konfirmasi Penerimaan', 'var(--c3)', 2],
];

/* Tren aktivitas: bar total + 3 garis, digambar sesuai lebar nyata container */
export function TrendChart({ N }: { N: number }) {
  const { docs } = useDots();
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const upd = () => setW(Math.floor(el.clientWidth));
    upd();
    const ro = new ResizeObserver(upd); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  let svg: React.ReactNode = null;
  if (W) {
    const keys = [...Array(N)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (N - 1 - i)); return d; }), ev = evts(docs);
    const data = SR.map(s => keys.map(k => ev.filter(e => s[0].test(e.aksi) && new Date(e.t).toDateString() === k.toDateString()).length));
    const tot = keys.map((_, i) => data[0][i] + data[1][i] + data[2][i]);
    const H = W < 480 ? 220 : 270, PL = 30, PR = 6, PT = 22, B = H - 26, CH = B - PT, gw = (W - PL - PR) / N, bw = Math.max(3, Math.min(40, Math.floor(gw * .56)));
    const ym = Math.max(4, Math.ceil(Math.max(...tot) / 4) * 4), X = (i: number) => PL + i * gw + gw / 2, Y = (v: number) => B - v / ym * CH, every = Math.max(1, Math.ceil(40 / gw));
    svg = (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tren aktivitas distribusi dokumen">
        {[0, 1, 2, 3, 4].map(k => { const y = Math.round(B - CH * k / 4) + .5; return <g key={k}><line x1={PL} x2={W - PR} y1={y} y2={y} stroke="var(--grid)" /><text x={PL - 8} y={y + 4} fontSize="11" textAnchor="end" fill="currentColor">{ym * k / 4}</text></g>; })}
        {keys.map((k, i) => { const v = tot[i]; return (
          <g key={i}>
            {v ? <><rect x={X(i) - bw / 2} y={Y(v)} width={bw} height={B - Y(v)} fill="var(--cbar)" shapeRendering="crispEdges" />
              {gw >= 24 && <text x={X(i)} y={Y(v) - 6} fontSize="12" fontWeight="700" textAnchor="middle" fill="var(--tx)">{v}</text>}</> : null}
            {(N - 1 - i) % every === 0 && <text x={X(i)} y={B + 18} fontSize="11" textAnchor="middle" fill="currentColor">{k.getDate()}/{k.getMonth() + 1}</text>}
          </g>); })}
        {SR.map((s, j) => <polyline key={j} points={data[j].map((v, i) => X(i) + ',' + Y(v)).join(' ')} fill="none" stroke={s[2]} strokeWidth={s[3]} strokeLinejoin="miter" strokeMiterlimit={3} strokeLinecap="butt" />)}
        {keys.map((k, i) => <rect key={i} x={PL + i * gw} y={PT} width={gw} height={CH} fill="transparent"><title>{`${k.getDate()}/${k.getMonth() + 1} · Total ${tot[i]}\n${SR.map((s, j) => s[1] + ': ' + data[j][i]).join('\n')}`}</title></rect>)}
      </svg>
    );
  }
  return (
    <>
      <div className="trend" ref={ref}>{svg}</div>
      <div className="lgd"><span><i style={{ background: 'var(--cbar)' }} />Total aktivitas</span>
        {[['Registrasi', '--c1'], ['Penyerahan', '--c2'], ['Konfirmasi Penerimaan', '--c3']].map(s => <span key={s[0]}><i className="ln" style={{ background: `var(${s[1]})` }} />{s[0]}</span>)}</div>
    </>
  );
}

/* Donut generik (Komposisi Aktivitas & Overview Status) */
export function Donut({ items, unit, label, suffix }: { items: [string, number, string][]; unit: string; label: string; suffix?: string }) {
  const tot = items.reduce((a, x) => a + x[1], 0), C = 2 * Math.PI * 54; let off = 0;
  const arcs = tot ? items.map((x, i) => {
    const l = x[1] / tot * C, el = x[1] ? <circle key={i} r="54" cx="80" cy="80" fill="none" stroke={x[2]} strokeWidth="22" strokeDasharray={`${l} ${C - l}`} strokeDashoffset={-off} transform="rotate(-90 80 80)"><title>{`${x[0]}: ${x[1]}${suffix || ''}`}</title></circle> : null;
    off += l; return el;
  }) : <circle r="54" cx="80" cy="80" fill="none" stroke="currentColor" opacity=".12" strokeWidth="22" />;
  return (
    <div className="dn">
      <svg viewBox="0 0 160 160" role="img" aria-label={label}>{arcs}
        <text x="80" y="80" textAnchor="middle" fontSize="28" fontWeight="700" fill="var(--tx)">{tot}</text>
        <text x="80" y="98" textAnchor="middle" fontSize="10" fill="var(--tx2)">{unit}</text></svg>
      <ul className="dnl">{items.map(x => <li key={x[0]}><i style={{ background: x[2] }} /><span>{x[0]}</span><b>{x[1]}</b><small>{tot ? Math.round(x[1] / tot * 100) : 0}%</small></li>)}</ul>
    </div>
  );
}

export function ActivityPie({ N }: { N: number }) {
  const { docs } = useDots();
  const k0 = new Date(); k0.setHours(0, 0, 0, 0); k0.setDate(k0.getDate() - (N - 1));
  const ev = evts(docs).filter(e => new Date(e.t) >= k0);
  const items = SR.map(s => [s[1], ev.filter(e => s[0].test(e.aksi)).length, s[2]] as [string, number, string]);
  return <Donut items={items} unit="aktivitas" label="Komposisi aktivitas distribusi dokumen" suffix=" aktivitas" />;
}

export type { Doc };
