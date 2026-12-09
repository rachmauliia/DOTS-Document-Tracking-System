'use client';
import React, { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ic } from '../lib/icons';
import { useDots } from './ctx';
import { MENU, PAGES, RL } from '../lib/shared';
import { TelegramModal } from './modals';

const GROUPS: [string, string[]][] = [['Generals', ['dashboard']], ['Workspace', ['registration', 'tracking', 'handover', 'history', 'report']], ['Master Data', ['mjenis', 'mkurir']]];

export default function Shell({ children }: { children: ReactNode }) {
  const { me, st, dark, toggleTheme, askReview, api, refresh, setRecent, toast, closeModal, openModal } = useDots();
  const pathname = usePathname(), router = useRouter();
  const [open, setOpen] = useState(false);
  const un = st.notifs.filter(n => !n.read).length;
  const key = Object.keys(PAGES).find(k => pathname === PAGES[k].href || pathname.startsWith(PAGES[k].href + '/')) || 'dashboard';

  useEffect(() => { document.documentElement.classList.remove('xopen'); }, [pathname]);
  useEffect(() => {
    const click = (e: MouseEvent) => { if (!(e.target as Element).closest('.pw')) setOpen(false); };
    const kd = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('click', click); document.addEventListener('keydown', kd);
    return () => { document.removeEventListener('click', click); document.removeEventListener('keydown', kd); };
  }, []);

  const toggleSide = () => document.documentElement.classList.toggle(innerWidth <= 800 ? 'xopen' : 'xoff');
  const logout = async () => { try { await fetch('/api/auth/logout', { method: 'POST' }); } finally { window.location.href = '/login'; } };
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
            <button className="ib" data-tip="Notifikasi" aria-label="Notifikasi" onClick={() => router.push('/notifikasi')}>{ic('bell')}{un ? <span className="n">{un}</span> : null}</button>
            <button className="ib" data-tip={dark ? 'Mode Terang' : 'Mode Gelap'} aria-label="Ganti Tema" onClick={toggleTheme}>{ic(dark ? 'sun' : 'moon')}</button>
            <div className={`pw ${open ? 'open' : ''}`}>
              <button className="pf" aria-haspopup="true" aria-label="Profil" onClick={e => { e.stopPropagation(); setOpen(o => !o); }}>
                <span className="pa">{me.nama[0]}</span><span className="pt"><b>{me.nama}</b><small>{RL[me.role]}</small></span></button>
              <div className="pop"><span className={`b ${me.status === 'TKO' ? 'prog' : 'gray'}`}>{me.status}</span>
                <small>{me.status === 'TKO' ? 'Tenaga Kerja Organik' : 'Tenaga Kerja Non-Organik'}</small>
                <b>{me.nama}</b><small>{RL[me.role]} · {me.dept}</small>
                <button className="btn o sm" onClick={() => { setOpen(false); openModal(<TelegramModal />); }}>{ic('phone')}Telegram</button>
                <button className="btn o sm" onClick={logout}>{ic('out')}Logout</button></div>
            </div>
          </div>
        </header>
        <div className="xc">{children}</div>
      </section>
    </div>
  );
}
