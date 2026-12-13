'use client';
import React, { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ic } from '../lib/icons';
import { useDots } from './ctx';
import { MENU, PAGES, rel, roleLabel } from '../lib/shared';
import type { Notif } from '../lib/types';

const GROUPS: [string, string[]][] = [['Generals', ['dashboard']], ['Workspace', ['registration', 'tracking', 'handover', 'history', 'report']], ['Master Data', ['mjenis', 'mkurir']]];

export default function Shell({ children }: { children: ReactNode }) {
  const { me, st, dark, toggleTheme, askReview, api, refresh, setRecent, toast, closeModal, openDetail } = useDots();
  const pathname = usePathname(), router = useRouter();
  const [open, setOpen] = useState(false), [nOpen, setNOpen] = useState(false);
  // Satu entri per id (jaga-jaga bila refresh beruntun menghasilkan data ganda).
  const notifs = st.notifs.filter((n, i, a) => a.findIndex(m => m.id === n.id) === i);
  const un = notifs.filter(n => !n.read).length;
  const key = Object.keys(PAGES).find(k => pathname === PAGES[k].href || pathname.startsWith(PAGES[k].href + '/')) || 'dashboard';

  useEffect(() => { document.documentElement.classList.remove('xopen'); setNOpen(false); }, [pathname]);
  // Halaman yang dipulihkan dari back/forward cache setelah logout → muat ulang agar server memeriksa sesi lagi.
  useEffect(() => {
    const ps = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener('pageshow', ps); return () => window.removeEventListener('pageshow', ps);
  }, []);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const t = e.target as Element;
      if (!t.closest('.pw')) setOpen(false);
      if (!t.closest('.nw')) setNOpen(false);
    };
    const kd = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setNOpen(o => { if (o) (document.querySelector('.nw > .ib') as HTMLElement | null)?.focus(); return false; }); } };
    document.addEventListener('click', click); document.addEventListener('keydown', kd);
    return () => { document.removeEventListener('click', click); document.removeEventListener('keydown', kd); };
  }, []);

  const mark = async (b: { id?: string; all?: boolean }) => {
    try { await api('POST', '/api/notifs', b); await refresh(); } catch (e: any) { toast(e.message || 'Gagal memperbarui notifikasi.', 'err'); }
  };
  // Klik notifikasi: tandai dibaca di database, lalu buka detail dokumen terkait (aksi sesuai peran ada di detail).
  const openNotif = (n: Notif) => {
    setNOpen(false);
    if (!n.read) mark({ id: n.id });
    if (n.doc) openDetail(n.doc);
    else router.push('/notifikasi');
  };
  const nIcon = (n: Notif) => /belum/i.test(n.judul) ? 'alert' : /diterima|selesai/i.test(n.judul) ? 'check' : /perjalanan|kurir|antar|diserahkan/i.test(n.judul) ? 'truck' : 'doc';
  const toggleSide = () => document.documentElement.classList.toggle(innerWidth <= 800 ? 'xopen' : 'xoff');
  const [out, setOut] = useState(false);
  // Logout: hapus cookie sesi di server, bersihkan data sesi di browser, lalu GANTI riwayat (replace) ke /login
  // sehingga tombol Back tidak membawa kembali ke halaman yang butuh login.
  const logout = async () => {
    if (out) return; setOut(true);
    try { await fetch('/api/auth/logout', { method: 'POST', cache: 'no-store' }); } catch { /* tetap diarahkan ke login */ }
    try { sessionStorage.clear(); } catch { /* abaikan */ }
    window.location.replace('/login');
  };
  const askReset = () => askReview({
    title: 'Reset Simulation', desc: 'Semua dokumen, riwayat, dan notifikasi dikembalikan ke data awal.', rows: [], okLabel: 'Ya, reset',
    okFn: async () => {
      try {
        await api('POST', '/api/reset');
        const s = await refresh(); setRecent(() => s.docs.filter(d => d.stage === 'reg').map(d => d.id));
        closeModal(); router.push('/dashboard'); toast('Simulasi dikembalikan ke data awal.');
      } catch (e: any) { toast(e.message, 'err'); }
    },
  });

  return (
    <div className="xw">
      <aside className="xs">
        <div className="xb"><div className="logo">D</div><div><b>DOTS</b><small>Document Tracking System</small></div></div>
        {GROUPS.map(g => {
          const it = g[1].filter(k => MENU[me.role].includes(k));
          return it.length ? <React.Fragment key={g[0]}><div className="xg">{g[0]}</div>
            {it.map(k => <Link key={k} href={PAGES[k].href} className={key === k ? 'on' : ''} title={PAGES[k].nav}>{ic(k)}<span>{PAGES[k].nav}</span></Link>)}</React.Fragment> : null;
        })}
      </aside>
      <div className="xo" onClick={toggleSide} />
      <section className="xm">
        <header className="xt">
          <div className="lft"><button className="sbi" title="Menu" aria-label="Menu" onClick={toggleSide}>{ic('panelC')}</button>
            <nav className="bc">{ic('home')}<span>›</span><b>{PAGES[key].title}</b></nav></div>
          <div className="tools">
            {me.role === 'admin' && <button className="btn o sm" onClick={askReset}>{ic('refresh')}<span className="tx">Reset Simulation</span></button>}
            <div className={`nw ${nOpen ? 'open' : ''}`}>
              <button className="ib" data-tip={nOpen ? undefined : 'Notifikasi'} aria-label={un ? `Notifikasi, ${un} belum dibaca` : 'Notifikasi'} aria-haspopup="dialog" aria-expanded={nOpen} aria-controls="notif-panel"
                onClick={e => { e.stopPropagation(); setOpen(false); setNOpen(o => !o); }}>{ic('bell')}{un ? <span className="n" aria-hidden="true">{un > 99 ? '99+' : un}</span> : null}</button>
              {nOpen ? (
                <div className="npop" id="notif-panel" role="dialog" aria-label="Notifikasi">
                  <div className="npop-h">
                    <b>Notifikasi</b>{un ? <span className="npop-c">{un} baru</span> : null}
                    {un ? <button type="button" className="npop-a" onClick={() => mark({ all: true })}>Tandai semua dibaca</button> : null}
                    <button type="button" className="npop-x" aria-label="Tutup notifikasi" onClick={() => setNOpen(false)}>{ic('x')}</button>
                  </div>
                  {notifs.length ? (
                    <ul className="npop-l">
                      {notifs.slice(0, 6).map(n => (
                        <li key={n.id}>
                          <button type="button" className={`npop-i ${n.read ? '' : 'un'}`} onClick={() => openNotif(n)}>
                            <span className="npop-ic">{ic(nIcon(n))}</span>
                            <span className="npop-b"><b>{n.judul}</b><span className="npop-t">{n.teks}</span><small>{rel(n.t)}{n.doc ? <> · <span className="mono">{n.doc}</span></> : null}</small></span>
                            {n.read ? null : <i className="ud" aria-label="Belum dibaca" />}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <div className="npop-e">{ic('bell')}<span>Belum ada notifikasi</span></div>}
                  <button type="button" className="npop-f" onClick={() => { setNOpen(false); router.push('/notifikasi'); }}>Lihat Semua Notifikasi</button>
                </div>
              ) : null}
            </div>
            <button className="ib" data-tip={dark ? 'Mode Terang' : 'Mode Gelap'} aria-label="Ganti Tema" onClick={toggleTheme}>{ic(dark ? 'sun' : 'moon')}</button>
            <div className={`pw ${open ? 'open' : ''}`}>
              <button className="pf" aria-haspopup="true" aria-label="Profil" onClick={e => { e.stopPropagation(); setOpen(o => !o); }}>
                <span className="pa">{me.nama[0]}</span><span className="pt"><b>{me.nama}</b><small>{roleLabel(me.role)}</small></span></button>
              <div className="pop" role="menu">
                <div className="pop-h"><span className="pop-av" aria-hidden="true">{me.nama[0]}</span>
                  <span className="pop-id"><b>{me.nama}</b><small>@{me.user}</small></span></div>
                <div className="pop-tags"><span className={`b ${me.status === 'TKO' ? 'prog' : 'gray'}`}>{me.status}</span><span className="b gray">{roleLabel(me.role)}</span></div>
                <dl className="pop-kv"><dt>Tipe</dt><dd>{me.status === 'TKO' ? 'Tenaga Kerja Organik' : 'Tenaga Kerja Non-Organik'}</dd><dt>Departemen</dt><dd>{me.dept}</dd></dl>
                <button type="button" className="pop-out" role="menuitem" onClick={logout} disabled={out} aria-busy={out}>{out ? <i className="spin" aria-hidden="true" /> : ic('out')}<span>{out ? 'Keluar…' : 'Logout'}</span></button></div>
            </div>
          </div>
        </header>
        <div className="xc">{children}</div>
      </section>
    </div>
  );
}
