'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';

type CodeResp = { code: string; window: number; expiresAt: number; serverNow: number; challengeExpiresAt: number; period: number };

/**
 * Pop-up bar nomor verifikasi internal.
 * - Nomor SELALU diambil dari server (GET /api/auth/code); browser tidak bisa membuatnya sendiri.
 * - Countdown memakai jam server (selisih jam dihitung dari serverNow) agar tidak terpengaruh jam perangkat.
 * - Saat jendela 60 detik habis, nomor baru diambil otomatis (tanpa refresh halaman).
 */
export default function VerificationBar({ onRotate, onExpired }: { onRotate?: (w: number) => void; onExpired: (msg: string) => void }) {
  const [data, setData] = useState<CodeResp | null>(null);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState('');
  const offset = useRef(0), busy = useRef(false), last = useRef<number | null>(null), retry = useRef<any>(null);
  const cbs = useRef({ onRotate, onExpired });
  cbs.current = { onRotate, onExpired };

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await fetch('/api/auth/code', { cache: 'no-store', headers: { Accept: 'application/json' } });
      const j = await r.json().catch(() => ({}));
      if (r.status === 410) { cbs.current.onExpired(j.error || 'Sesi verifikasi berakhir. Silakan login ulang.'); return; }
      if (!r.ok || !j.code) throw new Error(j.error || 'Gagal memuat nomor verifikasi.');
      offset.current = j.serverNow - Date.now();
      setErr('');
      setData(j);
      if (last.current !== null && last.current !== j.window) cbs.current.onRotate?.(j.window);
      last.current = j.window;
    } catch (e) {
      setErr((e as Error).message || 'Gagal memuat nomor verifikasi.');
      clearTimeout(retry.current);
      retry.current = setTimeout(() => { busy.current = false; load(); }, 3000);
      return;
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => { load(); return () => clearTimeout(retry.current); }, [load]);

  // Countdown lokal; begitu habis, ambil nomor baru dari server.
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

  // Kembali ke tab setelah lama: segarkan segera (timer browser bisa tertunda di tab latar).
  useEffect(() => {
    const v = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', v);
    return () => document.removeEventListener('visibilitychange', v);
  }, [load]);

  const period = data?.period || 60;
  const pctLeft = data ? Math.min(100, (left / period) * 100) : 100;
  const low = !!data && left <= 10;
  const digits = data ? data.code.split('') : ['', '', '', '', '', ''];
  const sessLeft = data ? Math.max(0, Math.ceil((data.challengeExpiresAt - (Date.now() + offset.current)) / 1000)) : 0;
  const mm = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

  return (
    <div className={`vbar ${low ? 'low' : ''}`} role="region" aria-label="Nomor verifikasi">
      <div className="vbar-in">
        <span className="vbar-ic" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>
        </span>
        <div className="vbar-main">
          <small>Nomor verifikasi Anda</small>
          {/* key = jendela: setiap nomor baru memicu animasi masuk */}
          <div className="vbar-code mono" key={data?.window ?? 'x'} aria-live="polite" aria-atomic="true">
            <span className="sr">Nomor verifikasi: {data ? digits.join(' ') : 'memuat'}</span>
            {digits.map((d, i) => <b key={i} aria-hidden="true" style={{ animationDelay: i * 35 + 'ms' }} className={i === 3 ? 'gap' : ''}>{d || '•'}</b>)}
          </div>
        </div>
        <div className="vbar-cd" aria-label={`Berganti dalam ${left} detik`}>
          <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5" className="tr" /><circle cx="18" cy="18" r="15.5" className="pr" style={{ strokeDashoffset: 97.4 - (97.4 * pctLeft) / 100 }} /></svg>
          <span className="mono">{data ? left : '–'}</span>
        </div>
      </div>
      <div className="vbar-pb" aria-hidden="true"><i style={{ width: pctLeft + '%' }} /></div>
      <p className="vbar-ft">{err ? <span className="vbar-err">{err} Mencoba lagi…</span>
        : data ? <>Nomor berganti otomatis setiap {period} detik · sesi verifikasi berakhir dalam <b className="mono">{mm(sessLeft)}</b></> : 'Memuat nomor verifikasi…'}</p>
    </div>
  );
}
