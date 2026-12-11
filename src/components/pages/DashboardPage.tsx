'use client';
import React, { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ic } from '../../lib/icons';
import { useDots } from '../ctx';
import { Badge, Chead, DocCards, Empty, Ovw, PageHeader, RowBtns, type ScardO } from '../ui';
import { ActivityPie, TrendChart } from '../charts';
import { AC, ST4, eic, evts, fmt, jn, late, needs, pct, stCls } from './dashboardBits';
import type { Doc } from '../../lib/types';

function Clock() {
  const [d, setD] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setD(new Date()), 1000); return () => clearInterval(t); }, []);
  return <>
    <b id="clk" className="clk">{d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(/\./g, ':')}</b>
    <span className="sep" /><span id="cdt">{d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></>;
}

function Indicators({ D }: { D: Doc[] }) {
  const dn = D.filter(d => d.stage === 'done'), op = D.filter(d => d.stage !== 'done'), rg = D.filter(d => d.stage === 'reg').sort((a, b) => a.dibuat.localeCompare(b.dibuat))[0];
  const dur = (ms: number) => { const m = Math.max(1, Math.round(ms / 6e4)); return m < 60 ? m + ' menit' : m < 1440 ? (m / 60).toFixed(1).replace('.0', '') + ' jam' : Math.round(m / 1440) + ' hari'; };
  const avg = dn.length ? dn.reduce((a, d) => a + (new Date(d.upd).getTime() - new Date(d.dibuat).getTime()), 0) / dn.length : 0;
  const R: [string, ReactNode, string, string, string][] = [
    ['Belum dikirim ke kurir', D.filter(d => d.stage === 'reg').length, rg ? 'Terlama menunggu ' + dur(Date.now() - new Date(rg.dibuat).getTime()) : 'Semua sudah dikirim', 'clock', 'w'],
    ['Terlambat atau gagal diterima', D.filter(late).length, 'Lebih dari 4 jam atau gagal', 'alert', 'r'],
    ['Dokumen Rahasia diproses', op.filter(d => d.tipe === 'Rahasia').length, 'Wajib scan wajah dan foto', 'lock', 'g'],
    ['Rata-rata waktu selesai', dn.length ? dur(avg) : '-', dn.length + ' dokumen selesai', 'check', 'o'],
  ];
  return <>{R.map((r, i) => <div className="ik" key={i}><span className={`si ${r[4]}`}>{ic(r[3])}</span><div><b>{r[0]}</b><small>{r[2]}</small></div><span className="v">{r[1]}</span></div>)}</>;
}

function StatusCard({ D }: { D: Doc[] }) {
  const T = D.length, L = ST4.map(s => [s[0], D.filter(d => d.status === s[0]).length, stCls[s[0]]] as [string, number, string]);
  const col: Record<string, string> = { gray: 'reg', warn: 'wait', prog: 'go', ok: 'ok' };
  return (
    <div className="card">
      <Chead i="doc" t="Status Dokumen" s="Posisi seluruh dokumen saat ini" r={<span className="b gray">{T} total</span>} />
      <div className="seg">{L.filter(x => x[1]).map(x => <i key={x[0]} style={{ flex: x[1], background: `var(--s-${col[x[2]]})` }} title={`${x[0]}: ${x[1]}`} />)}</div>
      <div className="stl">{L.map(x => <div className="str" key={x[0]}><span className={`b ${x[2]}`}><i />{x[0]}</span><b>{x[1]}</b><small>{pct(x[1], T)}%</small><div className="pb2"><i className={x[2]} style={{ width: pct(x[1], T) + '%' }} /></div></div>)}</div>
    </div>
  );
}

export default function DashboardPage() {
  const { me, docs: D, act, openDetail } = useDots();
  const router = useRouter();
  const [cp, setCp] = useState(7);
  const R = me.role, n = D.filter(d => needs(d, me)), hr = new Date().getHours();
  const sal = hr < 11 ? 'pagi' : hr < 15 ? 'siang' : hr < 18 ? 'sore' : 'malam';
  const by = (f: (d: Doc) => boolean) => D.filter(f).length, T = D.length, ev = evts(D).slice(0, 15);
  const go = (p: string, status?: string) => router.push(p + (status ? '?status=' + encodeURIComponent(status) : ''));
  const txt = { admin: ' dokumen menunggu dikirim ke kurir.', kurir: ' dokumen perlu Anda antar.', penerima: ' dokumen menunggu konfirmasi Anda.' }[R];
  const cta = R === 'admin' ? <button className="btn" onClick={() => router.push('/registration?new=1')}>{ic('plus')}Daftarkan dokumen</button>
    : R === 'penerima' ? (n.length ? <button className="btn" onClick={() => act('confirm', n[0].id)}>{ic('check')}Konfirmasi</button> : null)
      : (n.length ? <button className="btn" onClick={() => router.push('/handover')}>{ic('handover')}Buka Handover</button> : null);
  const card = (l: string, v: number, i: string, k: string, c: string, on: () => void, base?: number): ScardO => ({ l, v, i, k, c, on, p: pct(v, base === undefined ? T : base) });

  const hello = (
    <div className="card hello"><div className="gic">{ic(hr < 18 ? 'sun' : 'moon')}</div>
      <div className="hello-t"><h2>Selamat {sal}, <span>{me.nama}</span></h2><p className="hint">{n.length ? <>Ada <b>{n.length}</b>{txt}</> : 'Tidak ada tindakan tertunda saat ini.'}</p></div>
      <div className="when">{ic('clock')}<Clock /></div>{cta}</div>
  );
  // Seluruh bagian (judul, daftar dokumen, dan tombol "Lihat semua") berada DI DALAM satu card;
  // tombol ditempatkan di footer card sehingga tidak keluar frame / bertabrakan dengan card Aktivitas Terbaru.
  const todo = (h: string, s: string, L: Doc[], btns: ((d: Doc) => ReactNode) | undefined, none: string, sub: ReactNode, more?: ReactNode) => (
    <section className="card todo">
      <div className="sech"><h3>{ic('alert')}{h}</h3><span className="hint">{s}</span></div>
      {L.length ? <DocCards docs={L} btns={btns} /> : <Empty t={none} s={sub} i="check" />}
      {more ? <div className="card-ft">{more}</div> : null}
    </section>
  );
  const feed = (
    <div className="card">
      <Chead i="history" t="Aktivitas Terbaru" s="Perubahan status dokumen terakhir" r={<button className="btn o sm" onClick={() => go('/history')}>Lihat semua riwayat</button>} />
      <div className="feed">{ev.length ? ev.map((e, i) => (
        <div className="lr" key={i} onClick={() => openDetail(e.id)} tabIndex={0} onKeyDown={x => { if (x.key === 'Enter') openDetail(e.id); }}>
          <div><p><span className="id">{e.id}</span> <b>{e.nama}</b></p><small className="hint">{e.oleh} · {fmt(e.t)}</small></div>
          <span className={`b ${AC[jn(e.aksi)]}`}>{ic(eic(e.aksi))}{e.aksi}</span></div>)) : <Empty t="Belum ada aktivitas" i="history" />}</div>
    </div>
  );

  let body: ReactNode;
  if (R === 'admin') {
    const done = by(d => d.stage === 'done'), lt = D.filter(late);
    body = <>
      <Ovw items={[card('Total Dokumen', T, 'doc', 'main', 'Seluruh dokumen', () => go('/tracking')), card('Dalam Proses', T - done, 'truck', 'prog', 'Belum selesai', () => go('/tracking')),
        card('Selesai', done, 'check', 'ok', 'Sudah diterima', () => go('/tracking', 'Selesai')), card('Perlu Tindak Lanjut', lt.length, 'alert', 'warn', 'Terlambat atau gagal', () => go('/tracking', 'Terlambat'))]} />
      <div className="pair">
        <div className="card"><Chead i="report" t="Tren Aktivitas Distribusi" s="Registrasi, penyerahan, dan konfirmasi per tanggal"
          r={<select className="sel" aria-label="Periode" value={cp} onChange={e => setCp(+e.target.value)}><option value={7}>7 hari terakhir</option><option value={30}>30 hari terakhir</option></select>} /><TrendChart N={cp} /></div>
        <div className="card"><Chead i="report" t="Komposisi Aktivitas" s="Proporsi pada periode terpilih" /><ActivityPie N={cp} /></div>
      </div>
      <div className="pair even"><StatusCard D={D} /><div className="card"><Chead i="alert" t="Indikator Penting" s="Hal yang perlu diperhatikan" /><Indicators D={D} /></div></div>
      {todo('Perlu Tindak Lanjut', lt.length + ' dokumen', lt.slice(0, 3), undefined, 'Tidak ada dokumen terlambat', '',
        lt.length > 3 ? <button className="btn o sm" onClick={() => go('/tracking', 'Terlambat')}>Lihat semua ({lt.length})</button> : null)}
      {feed}
    </>;
  } else if (R === 'kurir') {
    body = <>
      <Ovw items={[card('Total Dokumen Saya', T, 'doc', 'main', 'Ditugaskan kepada Anda', () => go('/tracking')), card('Perlu Diantar', by(d => ['transit', 'failed'].includes(d.stage)), 'truck', 'prog', 'Sedang Anda bawa', () => go('/handover?tab=antar')),
        card('Menunggu Konfirmasi', by(d => d.stage === 'delivered'), 'clock', 'warn', 'Menunggu penerima', () => go('/tracking', 'Menunggu Penerimaan')), card('Selesai', by(d => d.stage === 'done'), 'check', 'ok', 'Sudah diterima', () => go('/tracking', 'Selesai'))]} />
      {todo('Daftar Tugas', n.length + ' dokumen', n, d => <RowBtns d={d} types={['deliver', 'issue']} />, 'Tidak ada dokumen yang perlu diantar', <span className="hint">Dokumen yang ditugaskan kepada Anda akan ditampilkan di sini.</span>)}
      {feed}
    </>;
  } else {
    body = <>
      <Ovw items={[card('Total Dokumen Saya', T, 'doc', 'main', 'Ditujukan kepada Anda', () => go('/tracking')), card('Menunggu Konfirmasi', by(d => d.stage === 'delivered'), 'clock', 'warn', 'Perlu Anda konfirmasi', () => go('/handover')),
        card('Dalam Proses', by(d => !['delivered', 'done'].includes(d.stage)), 'truck', 'prog', 'Belum sampai', () => go('/tracking')), card('Sudah Diterima', by(d => d.stage === 'done'), 'check', 'ok', 'Selesai', () => go('/tracking', 'Selesai'))]} />
      {todo('Menunggu Konfirmasi Anda', n.length + ' dokumen', n, d => <RowBtns d={d} types={['confirm']} />, 'Tidak ada dokumen yang menunggu konfirmasi', <span className="hint">Dokumen yang diserahkan kurir akan ditampilkan di sini.</span>)}
      {feed}
    </>;
  }
  return <><PageHeader page="dashboard" />{hello}{body}</>;
}
