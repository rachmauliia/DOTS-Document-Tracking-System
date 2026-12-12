'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';

type CodeResp = { code: string; window: number; expiresAt: number; serverNow: number; challengeExpiresAt: number; period: number };

/**
 * Pop-up nomor verifikasi (bentuk "pill" ringkas).
 * - Nomor SELALU diambil dari server (GET /api/auth/code); browser tidak bisa membuatnya sendiri.
 * - Countdown memakai jam server (selisih jam dihitung dari serverNow).
 * - Saat jendela 60 detik habis, nomor baru diambil otomatis (tanpa refresh halaman).
 */
export default function VerificationBar({ onRotate, onExpired }: { onRotate?: (w: number) => void; onExpired: (msg: string) => void }) {
  const [data, setData] = useState<CodeResp | null>(null);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState('');
  const offset = useRef(0), busy = useRef(false), last = useRef<number | null>(null), retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cbs = useRef({ onRotate, onExpired });
  cbs.current = { onRotate, onExpired };

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await fetch('/api/auth/code', { cache: 'no-store', headers: { Accept: 'application/json' } });
      const j = await r.json().catch(() => ({}));
      if (r.status === 410) { cbs.current.onExpired(j.error || 'Sesi verifikasi berakhir. Silakan login ulang.'); return; }
      if (!r.ok || !j.code) throw new Error(j.error || 'Gagal memuat nomor.');
      offset.current = j.serverNow - Date.now();
      setErr('');
      setData(j);
      if (last.current !== null && last.current !== j.window) cbs.current.onRotate?.(j.window);
      last.current = j.window;
    } catch (e) {
      setErr((e as Error).message || 'Gagal memuat nomor.');
      clearTimeout(retry.current);
      retry.current = setTimeout(() => { busy.current = false; load(); }, 3000);
      return;
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => { load(); return () => clearTimeout(retry.current); }, [load]);

  useEffect(() => {
    if (!data) return;
    const tick = () => {
      const ms = data.expiresAt - (Date.now() + offset.current);
      setLeft(Math.max(0, Math.ceil(ms / 1000)));
      if (ms <= 0) load();
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [data, load]);

  useEffect(() => {
    const v = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', v);
    return () => document.removeEventListener('visibilitychange', v);
  }, [load]);

  const period = data?.period || 60;
  const pct = data ? Math.min(100, (left / period) * 100) : 100;
  const low = !!data && left <= 10;
  const shown = data ? data.code.slice(0, 3) + ' ' + data.code.slice(3) : '••• •••';

  return (
    <div className={`vpill ${low ? 'low' : ''} ${err ? 'bad' : ''}`} role="region" aria-label="Nomor verifikasi">
      <span className="vp-ic" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>
      </span>
      <span className="vp-tx">{err ? <span className="vp-err">{err} Mencoba lagi…</span> : <>Nomor verifikasi</>}</span>
      {/* key = jendela: setiap nomor baru memicu animasi masuk */}
      <kbd className="vp-code" key={data?.window ?? 'x'} aria-live="polite" aria-atomic="true">
        <span className="sr">Nomor verifikasi: {data ? data.code.split('').join(' ') : 'memuat'}</span>
        <span aria-hidden="true">{shown}</span>
      </kbd>
      <span className="vp-cd" aria-label={`Berganti dalam ${left} detik`} style={{ ['--p' as any]: pct + '%' }}>
        <span className="mono">{data ? left : '–'}</span>s
      </span>
    </div>
  );
}
