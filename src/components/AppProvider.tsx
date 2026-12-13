'use client';
import React, { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Ctx, type DotsCtx, type EvDraft, type ReviewOpts } from './ctx';
import { DetailModal, EvidenceModal, IssueModal, KurirModal, ReviewModal } from './modals';
import { ic } from '../lib/icons';
import { ACT, canDo } from '../lib/shared';
import type { AppState } from '../lib/types';

const EV0: EvDraft = { foto: null, wajah: null, cam: null, err: {} };

export default function AppProvider({ initial, children }: { initial: AppState; children: ReactNode }) {
  const [st, setSt] = useState<AppState>(initial);
  const [mounted, setMounted] = useState(false);
  const [modal, setModal] = useState<ReactNode>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string; type?: string }[]>([]);
  const [view, setView] = useState('table');
  const [ps, setPs] = useState(10);
  const [recent, setRecentS] = useState<string[]>(() => initial.docs.filter(d => d.stage === 'reg').map(d => d.id));
  const [ev, setEvS] = useState<EvDraft>(EV0);
  const [dark, setDark] = useState(false);
  const me = st.me;

  const toast = useCallback((msg: string, type?: 'err') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }, []);
  const closeModal = useCallback(() => setModal(null), []);
  const openModal = useCallback((n: ReactNode) => setModal(n), []);

  useEffect(() => {
    setMounted(true);
    setDark(document.documentElement.dataset.theme === 'dark');
    try {
      const w = sessionStorage.getItem('dots_welcome');
      if (w) { sessionStorage.removeItem('dots_welcome'); toast('Selamat datang, ' + w + '.'); }
    } catch { /* abaikan */ }
  }, [toast]);

  const api = useCallback(async (method: string, url: string, body?: any) => {
    const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !url.includes('/auth/')) { window.location.href = '/api/auth/clear'; throw new Error(j.error || 'Sesi berakhir.'); }
    if (!r.ok) throw new Error(j.error || 'Permintaan gagal.');
    return j;
  }, []);
  const refresh = useCallback(async () => { const s = await api('GET', '/api/state'); setSt(s); return s as AppState; }, [api]);

  const getDoc = useCallback((id: string) => st.docs.find(d => d.id === id), [st.docs]);
  const can = useCallback((t: string, d: any) => canDo(t, d, me), [me]);
  const askReview = useCallback((o: ReviewOpts) => setModal(<ReviewModal o={o} />), []);
  const openDetail = useCallback((id: string) => {
    if (st.docs.some(d => d.id === id)) setModal(<DetailModal id={id} />);
    else toast('Dokumen tidak tersedia untuk akun Anda.', 'err');
  }, [st.docs, toast]);
  const setRecent = useCallback((f: (r: string[]) => string[]) => setRecentS(f), []);
  const setEv = useCallback((f: (e: EvDraft) => EvDraft) => setEvS(f), []);

  const delDoc = useCallback((id: string) => {
    const d = st.docs.find(x => x.id === id);
    if (!d || !canDo('manage', d, me)) return toast('Hanya dokumen yang belum diserahkan ke kurir yang bisa dihapus.', 'err');
    askReview({
      title: 'Hapus Dokumen', desc: 'Dokumen dan notifikasi terkait akan dihapus dari sistem.',
      rows: [['ID', <b key="v" className="id">{d.id}</b>], ['Dokumen', d.nama], ['Penerima', d.penerima]], okLabel: 'Ya, hapus',
      okFn: async () => {
        try {
          await api('DELETE', '/api/docs/' + id);
          setRecentS(r => r.filter(x => x !== id)); closeModal(); await refresh(); toast('Dokumen ' + id + ' dihapus.');
        } catch (e: any) { toast(e.message, 'err'); }
      },
    });
  }, [st.docs, me, askReview, api, closeModal, refresh, toast]);

  const act = useCallback((t: string, id: string) => {
    const d = st.docs.find(x => x.id === id);
    if (!d || !canDo(t, d, me)) return toast('Aksi ini tidak diizinkan untuk akun Anda.', 'err');
    if (t === 'pickup') return setModal(<KurirModal id={id} />);
    if (t === 'issue') return setModal(<IssueModal id={id} />);
    if (t === 'deliver') { setEvS(EV0); return setModal(<EvidenceModal id={id} />); }
    askReview({
      title: ACT[t].t, desc: ACT[t].d,
      rows: [['ID Dokumen', <b key="v" className="id">{d.id}</b>], ['Dokumen', d.nama], ['Pengirim', d.pengirim], ['Penerima', d.penerima + ' (' + d.deptTujuan + ')'], ['Kurir', <b key="v">{d.kurir || '-'}</b>], ['Dicatat oleh', me.nama + ' (' + { admin: 'Admin', kurir: 'Kurir', penerima: 'Penerima' }[me.role] + ')']],
      okLabel: 'Konfirmasi', backFn: () => openDetail(id),
      okFn: async () => {
        try { await api('POST', `/api/docs/${id}/action`, { type: t }); closeModal(); await refresh(); toast(ACT[t].t + ' berhasil untuk ' + id + '.'); }
        catch (e: any) { toast(e.message, 'err'); }
      },
    });
  }, [st.docs, me, askReview, api, closeModal, refresh, toast, openDetail]);

  /*
   * Ganti tema dengan efek "diagonal circular reveal": tema baru muncul sebagai lingkaran yang membesar dari POJOK
   * KIRI BAWAH sampai menutup pojok kanan atas. Memakai View Transitions API bawaan browser (tanpa library):
   * browser memotret tampilan lama, menerapkan tema baru sekali saja, lalu menganimasikan clip-path snapshot baru,
   * sehingga tidak ada kedipan atau warna yang berubah bertahap per komponen.
   * - Browser tanpa View Transitions: fallback transisi warna singkat (kelas theme-anim).
   * - prefers-reduced-motion: langsung berganti tanpa animasi.
   */
  const toggleTheme = useCallback(() => {
    const root = document.documentElement, n = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      root.dataset.theme = n;
      try { localStorage.setItem('dots_theme', n); } catch { /* abaikan */ }
      flushSync(() => setDark(n === 'dark')); // ikon tombol tema ikut berganti di dalam snapshot yang sama
    };
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };
    if (calm) { apply(); return; }
    if (!doc.startViewTransition) {
      root.classList.add('theme-anim'); clearTimeout((window as any).__dotsThemeT);
      (window as any).__dotsThemeT = setTimeout(() => root.classList.remove('theme-anim'), 360);
      apply(); return;
    }
    root.classList.add('vt-theme');
    const t = doc.startViewTransition(apply);
    t.ready.then(() => {
      const w = window.innerWidth, h = window.innerHeight, r = Math.ceil(Math.hypot(w, h));
      root.animate({ clipPath: [`circle(0px at 0px ${h}px)`, `circle(${r}px at 0px ${h}px)`] },
        { duration: 650, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' });
    }).catch(() => { /* transisi dibatalkan browser: tema tetap sudah diterapkan */ });
    t.finished.finally(() => root.classList.remove('vt-theme'));
  }, []);

  const value = useMemo<DotsCtx>(() => ({
    st, me, docs: st.docs, refresh, api, toast, openModal, closeModal, askReview, openDetail, act, delDoc, getDoc, can,
    view, setView, ps, setPs, recent, setRecent, ev, setEv, dark, toggleTheme,
  }), [st, me, refresh, api, toast, openModal, closeModal, askReview, openDetail, act, delDoc, getDoc, can, view, ps, recent, setRecent, ev, setEv, dark, toggleTheme]);

  return (
    <Ctx.Provider value={value}>
      {mounted && children}
      <div id="modal">{modal}</div>
      <div id="toasts">{toasts.map(t => <div key={t.id} className={`t ${t.type || ''}`}>{ic(t.type === 'err' ? 'alert' : 'check')}<span>{t.msg}</span></div>)}</div>
    </Ctx.Provider>
  );
}
