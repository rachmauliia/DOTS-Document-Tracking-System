'use client';
import React, { useRef, useState } from 'react';
import { DEMO_PASSWORD } from '../lib/shared';
import VerificationBar from './VerificationBar';

type Tipe = 'TKO' | 'TKNO';

/* Metode masuk karyawan organik (TKO). Sama seperti versi sebelumnya, pilihan ini hanya penanda
   tampilan: kredensial tetap diverifikasi oleh /api/auth/login (tidak ada SSO pihak ketiga). */
const METHODS: { id: string; label: string; mark: string; tone: string }[] = [
  { id: 'ESS/MSS/SAP', label: 'Sign in with ESS/MSS/SAP', mark: 'SAP', tone: 'sap' },
  { id: 'PISMART/Identik', label: 'Sign in with PISMART/Identik', mark: 'PI', tone: 'pi' },
  { id: 'DOF', label: 'Sign in with DOF (Digital Office)', mark: 'DOF', tone: 'dof' },
  { id: 'DEMPLON', label: 'Sign in with DEMPLON', mark: 'D', tone: 'dem' },
];

const Eye = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {off ? <><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" /><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" /><path d="m1 1 22 22" /></>
      : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>}
  </svg>
);

export default function LoginView({ demo, showDemo }: { demo: { user: string; status: string }[]; showDemo: boolean }) {
  const [step, setStep] = useState(1), [tipe, setTipe] = useState<Tipe>('TKO'), [metode, setMetode] = useState('');
  const [user, setUser] = useState(''), [pass, setPass] = useState(''), [show, setShow] = useState(false);
  const [err, setErr] = useState(''), [hp, setHp] = useState(''), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const [barKey, setBarKey] = useState(0);
  const otp = useRef<(HTMLInputElement | null)[]>([]);
  const userRef = useRef<HTMLInputElement>(null);

  const focus = (i = 0) => setTimeout(() => otp.current[i]?.focus(), 50);
  const code = () => [0, 1, 2, 3, 4, 5].map(i => otp.current[i]?.value || '').join('');
  const clearOtp = () => otp.current.forEach(el => { if (el) el.value = ''; });
  const post = async (url: string, body?: any) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    return { r, j: await r.json().catch(() => ({})) };
  };
  const toLogin = (msg: string) => { setStep(1); setErr(msg); setNote(''); };

  const signIn = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    if (!user.trim()) return setErr('Username wajib diisi.');
    if (!pass) return setErr('Password wajib diisi.');
    setBusy(true);
    const { r, j } = await post('/api/auth/login', { tipe, user, pass }).finally(() => setBusy(false));
    if (!r.ok) { setErr(j.error || 'Gagal masuk.'); if (r.status === 429) setPass(''); return; }
    setErr(''); setPass(''); setShow(false); setHp(j.hp || ''); setNote(''); setBarKey(k => k + 1); setStep(2); focus();
  };
  const verify = async () => {
    const v = code();
    if (v.length < 6) { setErr('Masukkan 6 digit nomor verifikasi.'); return focus(); }
    if (busy) return;
    setBusy(true);
    const { r, j } = await post('/api/auth/otp', { code: v }).finally(() => setBusy(false));
    if (!r.ok) {
      // jumlah percobaan & masa berlaku dihitung di SERVER; browser hanya menampilkan hasilnya
      if (j.expired || j.locked) return toLogin(j.error || 'Silakan login ulang.');
      clearOtp(); setErr(j.error || 'Nomor verifikasi salah.');
      if (j.stale) setBarKey(k => k + 1); // ambil ulang nomor terbaru dari server
      return focus();
    }
    setErr(''); setStep(3);
    try { sessionStorage.setItem('dots_welcome', j.nama); } catch { /* abaikan */ }
    setTimeout(() => { window.location.href = '/dashboard'; }, 900);
  };
  const restart = async () => {
    const { r, j } = await post('/api/auth/resend');
    if (!r.ok) { if (r.status === 429) { setErr(j.error); return; } return toLogin(j.error || 'Silakan login ulang.'); }
    clearOtp(); setErr(''); setNote('Sesi verifikasi baru dibuat. Nomor sebelumnya tidak berlaku lagi.'); setBarKey(k => k + 1); focus();
  };
  const back = () => { setStep(1); setErr(''); setNote(''); };

  const otpIn = (el: HTMLInputElement, i: number) => {
    el.value = el.value.replace(/\D/g, '').slice(-1);
    if (el.value && i < 5) otp.current[i + 1]?.focus();
    if (i === 5 && code().length === 6) verify();
  };
  const otpKey = (e: React.KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key === 'Backspace' && !e.currentTarget.value && i > 0) otp.current[i - 1]?.focus();
    if (e.key === 'Enter') verify();
  };
  const otpPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const t = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    t.split('').forEach((ch, i) => { if (otp.current[i]) otp.current[i]!.value = ch; });
    if (t.length === 6) verify(); else focus(Math.min(t.length, 5));
  };

  const pickMethod = (id: string) => { setMetode(id); setErr(''); userRef.current?.focus(); };
  const pickTipe = (t: Tipe) => { setTipe(t); setErr(''); if (t === 'TKNO') setMetode(''); };
  const cs = demo.filter(c => c.status === tipe);
  const errBox = err ? <div className="au-err" role="alert">{err}</div> : null;

  return (
    <div className="au">
      <header className="au-brand">
        <h1>KUJANG ID</h1>
        <p>Identity Provider</p>
      </header>

      {step === 2 && <VerificationBar key={barKey} onExpired={toLogin} onRotate={() => { clearOtp(); setNote('Nomor baru diterbitkan. Nomor sebelumnya sudah tidak berlaku.'); focus(); }} />}

      <main className="au-card">
        {step === 1 && <form onSubmit={signIn} noValidate>
          <h2>Sign in</h2>
          <p className="au-sub">Please enter your credentials below</p>

          <div className="au-seg" role="radiogroup" aria-label="Tipe akun">
            {(['TKO', 'TKNO'] as Tipe[]).map(t => (
              <button key={t} type="button" role="radio" aria-checked={tipe === t} className={tipe === t ? 'on' : ''} onClick={() => pickTipe(t)}>
                {t}<small>{t === 'TKO' ? 'Karyawan organik' : 'Non-organik'}</small>
              </button>))}
          </div>

          {tipe === 'TKO' ? <div className="au-sso">
            {METHODS.map(m => (
              <button key={m.id} type="button" className={`au-sbtn ${metode === m.id ? 'on' : ''}`} aria-pressed={metode === m.id} onClick={() => pickMethod(m.id)}>
                <span className={`au-mk ${m.tone}`} aria-hidden="true">{m.mark}</span>{m.label}
              </button>))}
          </div> : <p className="au-info">Tenaga Kerja Non-Organik: gunakan username &amp; password dari IT Support.</p>}

          <div className="au-or"><span>or</span></div>
          {metode && tipe === 'TKO' && <p className="au-pick">Metode: <b>{metode}</b> — masukkan kredensial Anda.</p>}

          <label className="au-f">
            <span>Username</span>
            <input ref={userRef} value={user} placeholder="Username" autoComplete="username" autoCapitalize="none" spellCheck={false}
              onChange={e => setUser(e.target.value)} />
          </label>
          <label className="au-f">
            <span>Password</span>
            <span className="au-pw">
              <input type={show ? 'text' : 'password'} value={pass} placeholder="Password" autoComplete="current-password" onChange={e => setPass(e.target.value)} />
              <button type="button" className="au-eye" onClick={() => setShow(s => !s)} aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={show}><Eye off={show} /></button>
            </span>
          </label>
          {errBox}
          <button className="au-btn" type="submit" disabled={busy}>{busy ? 'Memproses…' : 'Sign in'}</button>
          <p className="au-terms">By continuing, you agree to our Terms of Service and Privacy Policy</p>
          <p className="au-help">Lupa password atau akun terkunci? <b>Hubungi IT Support ext. 1234</b></p>

          {showDemo && <div className="au-demo">Simulasi · password: <b>{DEMO_PASSWORD}</b><br />Username {tipe}: {cs.map((c, i) => <React.Fragment key={c.user}>{i > 0 && ', '}
            <button type="button" className="lnk" onClick={() => { setUser(c.user); setPass(DEMO_PASSWORD); setErr(''); }}>{c.user}</button></React.Fragment>)}</div>}
        </form>}

        {step === 2 && <div>
          <button className="au-back" type="button" onClick={back}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>Kembali
          </button>
          <h2>Verifikasi</h2>
          <p className="au-sub">Ketik nomor 6 digit yang tampil pada <b>pop-up bar</b> di atas{hp ? <> untuk akun <b>{hp}</b></> : null}.</p>
          <div className="otp au-otp">{[0, 1, 2, 3, 4, 5].map(i => <input key={i} className="ob" ref={el => { otp.current[i] = el; }} maxLength={1} inputMode="numeric" pattern="[0-9]*"
            autoComplete={i ? 'off' : 'one-time-code'} aria-label={'Digit ' + (i + 1)} onChange={e => otpIn(e.target, i)} onKeyDown={e => otpKey(e, i)} onPaste={otpPaste} />)}</div>
          {errBox}
          {!err && note && <p className="au-note" role="status">{note}</p>}
          <button className="au-btn" type="button" onClick={verify} disabled={busy}>{busy ? 'Memverifikasi…' : 'Verifikasi & Masuk'}</button>
          <p className="au-help">Nomor tidak muncul? <button type="button" className="lnk" onClick={restart}>Buat sesi verifikasi baru</button></p>
          <p className="au-terms">Nomor berlaku 60 detik · maks. 3× salah · sesi verifikasi 5 menit</p>
        </div>}

        {step === 3 && <div className="au-done" role="status"><div className="sp" /><b>Menghubungkan ke DOTS…</b></div>}
      </main>
      {showDemo && <p className="au-foot">Mode simulasi.</p>}
    </div>
  );
}
