'use client';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDots } from './ctx';
import { evts, fmt } from '../lib/shared';
import { ic } from '../lib/icons';
import { Chead, Empty } from './ui';
import type { Doc } from '../lib/types';

/* Jenis aktivitas riwayat dokumen (dari tabel document_history, bukan data dummy). */
export const ATYPES = [
  { k: 'reg', re: /didaftarkan/i, l: 'Registrasi', c: 'var(--c1)' },
  { k: 'ambil', re: /diambil kurir/i, l: 'Diambil kurir', c: 'var(--c4)' },
  { k: 'serah', re: /diserahkan ke penerima/i, l: 'Penyerahan', c: 'var(--c2)' },
  { k: 'gagal', re: /belum berhasil/i, l: 'Belum diterima', c: 'var(--c5)' },
  { k: 'konf', re: /dikonfirmasi/i, l: 'Konfirmasi', c: 'var(--c3)' },
] as const;
type TK = typeof ATYPES[number]['k'];
const STATUSES = ['Dokumen Didaftarkan', 'Dalam Perjalanan', 'Menunggu Penerimaan', 'Selesai'];
const typeOf = (aksi: string): TK | null => ATYPES.find(t => t.re.test(aksi))?.k ?? null;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day0 = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addD = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = (d: Date) => addD(day0(d), -((d.getDay() + 6) % 7));
const dm = (d: Date) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });

type Ev = ReturnType<typeof evts>[number] & { k: TK };
interface Bucket { from: Date; to: Date; label: string; long: string; ev: Ev[]; by: Record<TK, number>; tot: number }

/**
 * Panel aktivitas interaktif: filter periode (7/30/90 hari/kustom), tampilan harian/mingguan, jenis aktivitas,
 * status dokumen; tooltip; legenda yang bisa di-toggle; klik batang/segmen untuk melihat detail dokumen.
 */
export function ActivityPanel() {
  const { docs, openDetail } = useDots();
  const today = day0(new Date());
  const [per, setPer] = useState<'7' | '30' | '90' | 'c'>('7');
  const [cFrom, setCFrom] = useState(ymd(addD(today, -13))), [cTo, setCTo] = useState(ymd(today));
  const [gran, setGran] = useState<'auto' | 'day' | 'week'>('auto');
  const [typ, setTyp] = useState<'all' | TK>('all');
  const [stat, setStat] = useState('all');
  const [off, setOff] = useState<Set<TK>>(new Set());
  const [sel, setSel] = useState<{ kind: 'bucket'; i: number } | { kind: 'type'; k: TK } | null>(null);

  // Rentang tanggal
  let from: Date, to: Date, rangeErr = '';
  if (per === 'c') {
    from = day0(new Date(cFrom + 'T00:00')); to = day0(new Date(cTo + 'T00:00'));
    if (isNaN(+from) || isNaN(+to)) { rangeErr = 'Tanggal tidak valid.'; from = addD(today, -6); to = today; }
    else if (from > to) { rangeErr = 'Tanggal awal harus sebelum tanggal akhir.'; [from, to] = [to, from]; }
    else if ((+to - +from) / 864e5 > 366) { rangeErr = 'Rentang maksimal 1 tahun; ditampilkan 1 tahun terakhir dari tanggal akhir.'; from = addD(to, -365); }
  } else { to = today; from = addD(today, -(+per - 1)); }
  const days = Math.round((+to - +from) / 864e5) + 1;
  const g = gran === 'auto' ? (days > 45 ? 'week' : 'day') : gran;
  const end = addD(to, 1);

  // Data nyata: riwayat semua dokumen yang boleh dilihat peran ini (state dari server sudah difilter per peran).
  const docStat = new Map(docs.map(d => [d.id, d.status]));
  const all: Ev[] = evts(docs).map(e => ({ ...e, k: typeOf(e.aksi) as TK })).filter(e => e.k);
  const inRange = all.filter(e => { const t = new Date(e.t); return t >= from && t < end; })
    .filter(e => stat === 'all' || docStat.get(e.id) === stat)
    .filter(e => typ === 'all' || e.k === typ);
  const vis = ATYPES.filter(t => !off.has(t.k) && (typ === 'all' || t.k === typ));
  const shown = inRange.filter(e => vis.some(t => t.k === e.k));

  // Kelompok per hari / minggu
  const buckets: Bucket[] = [];
  for (let s = g === 'week' ? monday(from) : from; s < end; s = addD(s, g === 'week' ? 7 : 1)) {
    const e2 = addD(s, g === 'week' ? 7 : 1), a = s < from ? from : s, z = addD(e2 < end ? e2 : end, -1);
    const ev = shown.filter(x => { const t = new Date(x.t); return t >= s && t < e2; });
    const by = Object.fromEntries(ATYPES.map(t => [t.k, ev.filter(x => x.k === t.k).length])) as Record<TK, number>;
    buckets.push({ from: a, to: z, label: g === 'week' ? dm(a) : `${a.getDate()}/${a.getMonth() + 1}`, long: g === 'week' ? `${dm(a)} – ${dm(z)}` : a.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'long' }), ev, by, tot: ev.length });
  }
  const selIdx = sel?.kind === 'bucket' && sel.i < buckets.length ? sel.i : -1;
  const detail: { title: string; ev: Ev[] } | null = selIdx >= 0 ? { title: buckets[selIdx].long, ev: buckets[selIdx].ev }
    : sel?.kind === 'type' ? { title: ATYPES.find(t => t.k === sel.k)!.l + ' · ' + dm(from) + ' – ' + dm(to), ev: shown.filter(e => e.k === sel.k) } : null;

  const toggle = (k: TK) => setOff(o => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const reset = () => { setPer('7'); setGran('auto'); setTyp('all'); setStat('all'); setOff(new Set()); setSel(null); };
  const dirty = per !== '7' || gran !== 'auto' || typ !== 'all' || stat !== 'all' || off.size > 0;

  const legend = <div className="lgd tg" role="group" aria-label="Tampilkan / sembunyikan jenis aktivitas">
    {ATYPES.filter(t => typ === 'all' || t.k === typ).map(t => <button type="button" key={t.k} aria-pressed={!off.has(t.k)} className={off.has(t.k) ? 'off' : ''} onClick={() => toggle(t.k)}>
      <i style={{ background: t.c }} />{t.l}<b>{inRange.filter(e => e.k === t.k).length}</b></button>)}</div>;

  return (
    <div className="ap">
      <div className="af card" role="group" aria-label="Filter grafik aktivitas">
        <div className="af-g"><span className="af-l">Periode</span>
          <div className="sgm" role="radiogroup" aria-label="Periode">{([['7', '7 hari'], ['30', '30 hari'], ['90', '90 hari'], ['c', 'Kustom']] as const).map(([v, l]) =>
            <button type="button" key={v} role="radio" aria-checked={per === v} className={per === v ? 'on' : ''} onClick={() => { setPer(v); setSel(null); }}>{l}</button>)}</div></div>
        {per === 'c' ? <div className="af-g"><span className="af-l">Rentang</span><div className="af-d">
          <input type="date" aria-label="Tanggal awal" value={cFrom} max={ymd(today)} onChange={e => { setCFrom(e.target.value); setSel(null); }} /><span>–</span>
          <input type="date" aria-label="Tanggal akhir" value={cTo} max={ymd(today)} onChange={e => { setCTo(e.target.value); setSel(null); }} /></div></div> : null}
        <div className="af-g"><span className="af-l">Tampilan</span>
          <div className="sgm" role="radiogroup" aria-label="Kelompok waktu">{([['day', 'Harian'], ['week', 'Mingguan']] as const).map(([v, l]) =>
            <button type="button" key={v} role="radio" aria-checked={g === v} className={g === v ? 'on' : ''} onClick={() => { setGran(v); setSel(null); }}>{l}</button>)}</div></div>
        <label className="af-g"><span className="af-l">Jenis aktivitas</span>
          <select className="sel" value={typ} onChange={e => { setTyp(e.target.value as any); setSel(null); }}><option value="all">Semua aktivitas</option>{ATYPES.map(t => <option key={t.k} value={t.k}>{t.l}</option>)}</select></label>
        <label className="af-g"><span className="af-l">Status dokumen</span>
          <select className="sel" value={stat} onChange={e => { setStat(e.target.value); setSel(null); }}><option value="all">Semua status</option>{STATUSES.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
        {dirty ? <button type="button" className="btn o sm af-r" onClick={reset}>{ic('refresh')}Reset filter</button> : null}
        {rangeErr ? <div className="err af-e" role="alert">{rangeErr}</div> : null}
      </div>
      <div className="pair">
        <div className="card"><Chead i="report" t="Tren Aktivitas Distribusi" s={`${g === 'week' ? 'Per minggu' : 'Per hari'} · ${dm(from)} – ${dm(to)} · klik batang untuk detail`} />
          {shown.length ? <Bars buckets={buckets} vis={vis.map(t => t.k)} sel={selIdx} onSel={i => setSel(selIdx === i ? null : { kind: 'bucket', i })} /> : <Empty t="Tidak ada aktivitas pada filter ini" i="report" s={dirty ? <button type="button" className="btn o sm" onClick={reset}>Reset filter</button> : <span className="hint">Belum ada riwayat dokumen pada periode ini.</span>} />}
          {legend}</div>
        <div className="card"><Chead i="report" t="Komposisi Aktivitas" s="Proporsi pada filter terpilih · klik untuk detail" />
          <Donut items={vis.map(t => [t.l, shown.filter(e => e.k === t.k).length, t.c] as [string, number, string])} unit="aktivitas" label="Komposisi aktivitas distribusi dokumen" suffix=" aktivitas"
            active={sel?.kind === 'type' ? ATYPES.find(t => t.k === sel.k)!.l : undefined}
            onPick={l => { const t = ATYPES.find(x => x.l === l)!; setSel(sel?.kind === 'type' && sel.k === t.k ? null : { kind: 'type', k: t.k }); }} /></div>
      </div>
      {detail ? <div className="card adt" aria-live="polite">
        <div className="adt-h"><div><b>Detail aktivitas</b><small>{detail.title} · {detail.ev.length} aktivitas</small></div>
          <button type="button" className="npop-x" aria-label="Tutup detail" onClick={() => setSel(null)}>{ic('x')}</button></div>
        {detail.ev.length ? <ul className="adt-l">{detail.ev.slice(0, 50).map((e, i) => { const t = ATYPES.find(x => x.k === e.k)!; return (
          <li key={e.id + e.t + i}><button type="button" onClick={() => openDetail(e.id)}>
            <i style={{ background: t.c }} aria-hidden="true" /><span className="adt-m"><b><span className="id">{e.id}</span> {e.nama}</b><small>{e.aksi} · {e.oleh}</small></span><time>{fmt(e.t)}</time></button></li>); })}</ul>
          : <p className="hint" style={{ margin: '8px 0 0' }}>Tidak ada aktivitas.</p>}
        {detail.ev.length > 50 ? <p className="hint" style={{ margin: '8px 0 0' }}>Menampilkan 50 dari {detail.ev.length}. Lihat semua di halaman History.</p> : null}
      </div> : null}
    </div>
  );
}

/* Grafik batang bertumpuk dengan tooltip (mouse & keyboard) */
function Bars({ buckets, vis, sel, onSel }: { buckets: Bucket[]; vis: TK[]; sel: number; onSel: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0), [tip, setTip] = useState<number | null>(null);
  const tipRef = useRef<HTMLDivElement>(null), ptr = useRef('mouse');
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const upd = () => setW(Math.floor(el.clientWidth));
    upd();
    const ro = new ResizeObserver(upd); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const N = buckets.length;
  const H = W < 480 ? 220 : 260, PL = 30, PR = 6, PT = 18, B = H - 26, CH = B - PT, gw = W ? (W - PL - PR) / N : 0, bw = Math.max(3, Math.min(36, Math.floor(gw * .6)));
  const ym = Math.max(4, Math.ceil(Math.max(0, ...buckets.map(b => b.tot)) / 4) * 4), X = (i: number) => PL + i * gw + gw / 2, Y = (v: number) => B - v / ym * CH, every = Math.max(1, Math.ceil(44 / (gw || 1)));
  const T = tip !== null ? buckets[tip] : null;
  // Posisi tooltip dihitung dari ukuran aslinya: di samping batang (kanan, atau kiri bila tidak muat), tidak pernah
  // keluar dari kontainer grafik, dan tidak menutupi batang yang sedang ditunjuk.
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (tip === null || !el || !W) { setPos(null); return; }
    const tw = el.offsetWidth, th = el.offsetHeight, x = X(tip), gap = 10, half = bw / 2;
    let left = x + half + gap;
    if (left + tw > W - 4) left = x - half - gap - tw;
    let top = Math.min(Math.max(4, Y(buckets[tip].tot) - th / 2), H - th - 4);
    if (left < 4) { // tidak muat di kedua sisi (layar sangat sempit): taruh DI ATAS batang
      left = Math.min(Math.max(4, x - tw / 2), W - tw - 4);
      top = Math.max(4, Y(buckets[tip].tot) - th - 8);
    }
    setPos({ left: Math.round(left), top: Math.round(top) });
  }, [tip, W, vis.join(), buckets]); // eslint-disable-line react-hooks/exhaustive-deps
  // Layar sentuh: ketuk di luar grafik menutup tooltip.
  useEffect(() => {
    if (tip === null) return;
    const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setTip(null); };
    document.addEventListener('pointerdown', out);
    return () => document.removeEventListener('pointerdown', out);
  }, [tip]);
  const tap = (i: number) => {
    // Sentuhan pertama pada batang menampilkan tooltip; sentuhan kedua membuka detail. Mouse/keyboard langsung detail.
    if (ptr.current !== 'mouse' && tip !== i) { setTip(i); return; }
    onSel(i);
  };
  return (
    <div className="trend" ref={ref} onMouseLeave={() => { if (ptr.current === 'mouse') setTip(null); }}>
      {W ? <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Grafik tren aktivitas. Gunakan Tab untuk berpindah antar batang, Enter untuk detail.">
        {[0, 1, 2, 3, 4].map(k => { const y = Math.round(B - CH * k / 4) + .5; return <g key={k}><line x1={PL} x2={W - PR} y1={y} y2={y} stroke="var(--grid)" /><text x={PL - 8} y={y + 4} fontSize="11" textAnchor="end" fill="currentColor">{ym * k / 4}</text></g>; })}
        {buckets.map((b, i) => {
          let acc = 0;
          return <g key={i} opacity={sel >= 0 && sel !== i ? .35 : 1}>
            {ATYPES.filter(t => vis.includes(t.k) && b.by[t.k]).map(t => { const y0 = Y(acc), v = b.by[t.k]; acc += v; return <rect key={t.k} x={X(i) - bw / 2} y={Y(acc)} width={bw} height={y0 - Y(acc)} fill={t.c} shapeRendering="crispEdges" />; })}
            {b.tot && gw >= 22 ? <text x={X(i)} y={Y(b.tot) - 5} fontSize="11.5" fontWeight="700" textAnchor="middle" fill="var(--tx)">{b.tot}</text> : null}
            {(N - 1 - i) % every === 0 && <text x={X(i)} y={B + 18} fontSize="11" textAnchor="middle" fill="currentColor">{b.label}</text>}
          </g>;
        })}
        {buckets.map((b, i) => <rect key={'h' + i} className="hit" x={PL + i * gw} y={PT} width={gw} height={CH} fill="transparent" tabIndex={0} role="button"
          aria-label={`${b.long}: ${b.tot} aktivitas. ${ATYPES.filter(t => vis.includes(t.k)).map(t => t.l + ' ' + b.by[t.k]).join(', ')}`} aria-pressed={sel === i}
          onPointerDown={e => { ptr.current = e.pointerType || 'mouse'; }} onMouseEnter={() => { if (ptr.current === 'mouse') setTip(i); }}
          onFocus={e => { if (e.currentTarget.matches(':focus-visible')) setTip(i); }} onBlur={() => { if (ptr.current === 'mouse') setTip(null); }} onClick={() => tap(i)}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setTip(i); onSel(i); } }} />)}
      </svg> : null}
      {T && tip !== null ? <div className="ctip" ref={tipRef} role="tooltip" style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}>
        <b>{T.long}</b>{ATYPES.filter(t => vis.includes(t.k)).map(t => <span key={t.k}><i style={{ background: t.c }} />{t.l}<em>{T.by[t.k]}</em></span>)}
        <span className="ctip-t">Total<em>{T.tot}</em></span></div> : null}
    </div>
  );
}

/** Fokus dari keyboard saja (bukan dari ketukan/klik, yang sudah ditangani onClick). */
const kb = (e: React.FocusEvent<Element>) => { try { return e.currentTarget.matches(':focus-visible'); } catch { return true; } };

/* Donut generik (Komposisi Aktivitas & Overview Status).
 * Interaksi: hover/fokus (mouse, keyboard) atau ketuk (layar sentuh) menyorot segmen, meredupkan yang lain,
 * dan menampilkan nilai + persentase segmen itu di tengah donut. Datanya selalu dari props (data asli). */
export function Donut({ items, unit, label, suffix, onPick, active }: { items: [string, number, string][]; unit: string; label: string; suffix?: string; onPick?: (label: string) => void; active?: string }) {
  const [hv, setHv] = useState<string | null>(null), ptr = useRef('mouse');
  const tot = items.reduce((a, x) => a + x[1], 0), C = 2 * Math.PI * 54; let off = 0;
  const foc = hv ?? active ?? null, F = foc ? items.find(x => x[0] === foc) : undefined;
  const pct = (v: number) => (tot ? Math.round(v / tot * 100) : 0);
  const enter = (k: string) => { if (ptr.current === 'mouse') setHv(k); };
  const leave = () => { if (ptr.current === 'mouse') setHv(null); };
  const pick = (k: string) => {
    // Sentuhan: ketuk pertama menyorot (tooltip di tengah), ketuk berikutnya menjalankan aksi/menutup sorotan.
    if (ptr.current !== 'mouse' && hv !== k) { setHv(k); return; }
    if (onPick) onPick(k); else setHv(hv === k ? null : k);
  };
  const arcs = tot ? items.map((x, i) => {
    const l = x[1] / tot * C, on = foc === x[0], dim = !!foc && !on;
    const el = x[1] ? <circle key={i} className={'dn-arc' + (on ? ' on' : '')} r="54" cx="80" cy="80" fill="none" stroke={x[2]} strokeWidth={on ? 27 : 22} opacity={dim ? .3 : 1}
      strokeDasharray={`${l} ${C - l}`} strokeDashoffset={-off} transform="rotate(-90 80 80)" tabIndex={0} role="button" aria-label={`${x[0]}: ${x[1]} ${unit} (${pct(x[1])}%)`}
      onPointerDown={e => { ptr.current = e.pointerType || 'mouse'; }} onMouseEnter={() => enter(x[0])} onMouseLeave={leave}
      onFocus={e => { if (kb(e)) setHv(x[0]); }} onBlur={() => setHv(null)} onClick={() => pick(x[0])}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (onPick) onPick(x[0]); } }}><title>{`${x[0]}: ${x[1]}${suffix || ''}`}</title></circle> : null;
    off += l; return el;
  }) : <circle r="54" cx="80" cy="80" fill="none" stroke="currentColor" opacity=".12" strokeWidth="22" />;
  return (
    <div className="dn" onMouseLeave={leave}>
      <svg viewBox="0 0 160 160" role="img" aria-label={label}>{arcs}
        {F ? <>
          <text x="80" y="76" textAnchor="middle" fontSize="26" fontWeight="700" fill="var(--tx)">{F[1]}</text>
          <text x="80" y="92" textAnchor="middle" fontSize="10" fontWeight="600" fill={F[2]}>{pct(F[1])}%</text>
          <text x="80" y="106" textAnchor="middle" fontSize="8.5" fill="var(--tx2)">{F[0].length > 20 ? F[0].slice(0, 19) + '…' : F[0]}</text>
        </> : <>
          <text x="80" y="80" textAnchor="middle" fontSize="28" fontWeight="700" fill="var(--tx)">{tot}</text>
          <text x="80" y="98" textAnchor="middle" fontSize="10" fill="var(--tx2)">{unit}</text></>}
      </svg>
      <p className="sr-only" aria-live="polite">{F ? `${F[0]}: ${F[1]} ${unit}, ${pct(F[1])} persen` : ''}</p>
      <ul className="dnl">{items.map(x => { const row = <><i style={{ background: x[2] }} /><span>{x[0]}</span><b>{x[1]}</b><small>{pct(x[1])}%</small></>;
        const cls = (active === x[0] ? 'on ' : '') + (foc === x[0] ? 'hv' : foc ? 'dim' : '');
        return <li key={x[0]} className={cls.trim()} onMouseEnter={() => enter(x[0])} onMouseLeave={leave}>
          {onPick ? <button type="button" aria-pressed={active === x[0]} onPointerDown={e => { ptr.current = e.pointerType || 'mouse'; }} onFocus={e => { if (kb(e)) setHv(x[0]); }} onBlur={() => setHv(null)} onClick={() => onPick(x[0])}>{row}</button> : row}</li>; })}</ul>
    </div>
  );
}

/* Batang horizontal (Overview Jenis Dokumen) dengan sorotan hover/fokus/ketuk dan tooltip jumlah + persentase. */
export function HBars({ items }: { items: [string, number, string][] }) {
  const [hv, setHv] = useState<string | null>(null), ptr = useRef('mouse');
  const mx = Math.max(1, ...items.map(x => x[1])), tot = items.reduce((a, x) => a + x[1], 0);
  useEffect(() => {
    if (hv === null || ptr.current === 'mouse') return;
    const close = (e: PointerEvent) => { if (!(e.target as Element).closest?.('.jbs')) setHv(null); };
    document.addEventListener('pointerdown', close); return () => document.removeEventListener('pointerdown', close);
  }, [hv]);
  return <div className="jbs" onMouseLeave={() => { if (ptr.current === 'mouse') setHv(null); }}>{items.map(x => {
    const on = hv === x[0], p = tot ? Math.round(x[1] / tot * 100) : 0;
    return <button type="button" className={'jb' + (on ? ' on' : hv ? ' dim' : '')} key={x[0]} aria-label={`${x[0]}: ${x[1]} dokumen (${p}%)`}
      onPointerDown={e => { ptr.current = e.pointerType || 'mouse'; }} onMouseEnter={() => { if (ptr.current === 'mouse') setHv(x[0]); }}
      onFocus={e => { if (kb(e)) setHv(x[0]); }} onBlur={() => setHv(null)} onClick={() => { if (ptr.current !== 'mouse') setHv(on ? null : x[0]); }}>
      <div className="jh"><span><i style={{ background: x[2] }} />{x[0]}</span><b>{x[1]}</b></div>
      <div className="jt"><i style={{ width: x[1] / mx * 100 + '%', background: x[2] }} /></div>
      {on ? <span className="jtip" role="tooltip">{x[1]} dokumen · {p}% dari {tot}</span> : null}
    </button>; })}</div>;
}

export type { Doc };
