'use client';
import React, { useRef, useState } from 'react';
import { DEMO_PASSWORD, LOGIN_PROVIDERS } from '../lib/shared';
import VerificationBar from './VerificationBar';
import { BackBtn } from './ui';

type Provider = (typeof LOGIN_PROVIDERS)[number];

/* Penanda visual per provider (bukan logo resmi merek). `info` = siapa yang memakai provider ini. */
const PROV: Record<Provider, { label: string; mark: React.ReactNode; tone: string; info: React.ReactNode }> = {
  'ESS/MSS/SAP': { label: 'ESS/MSS/SAP', tone: 'sap', mark: 'SAP', info: <>Untuk karyawan dengan akun <b>ESS/MSS/SAP</b>.</> },
  'PISMART/Identik': {
    label: 'PISMART/Identik', tone: 'pi', info: <>Untuk <b>TKO</b>, <b>PKWT</b>, dan <b>Penugasan PI</b>.</>,
    mark: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" /></svg>,
  },
  DOF: { label: 'DOF (Digital Office)', tone: 'dof', mark: 'DOF', info: <>Untuk pengguna <b>Digital Office</b> PT Pupuk Kujang.</> },
  DEMPLON: { label: 'DEMPLON', tone: 'dem', mark: 'd', info: <>Untuk pengguna akun <b>DEMPLON</b>.</> },
};

const Eye = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {off ? <><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" /><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" /><path d="m1 1 22 22" /></>
      : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>}
  </svg>
);
const Info = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>;

export default function LoginView({ demo, showDemo }: { demo: { user: string; status: string }[]; showDemo: boolean }) {
  const [step, setStep] = useState(1), [tipe, setTipe] = useState<'TKO' | 'TKNO'>('TKO'), [prov, setProv] = useState<Provider | null>(null);
  const [user, setUser] = useState(''), [pass, setPass] = useState(''), [show, setShow] = useState(false);
  const [err, setErr] = useState(''), [akun, setAkun] = useState(''), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const [barKey, setBarKey] = useState(0);
  const otp = useRef<(HTMLInputElement | null)[]>([]);
  const userRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  const focus = (i = 0) => setTimeout(() => otp.current[i]?.focus(), 50);
  const code = () => [0, 1, 2, 3, 4, 5].map(i => otp.current[i]?.value || '').join('');
  const clearOtp = () => otp.current.forEach(el => { if (el) el.value = ''; });
  const post = async (url: string, body?: any) => {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      return { r, j: await r.json().catch(() => ({})) };
    } catch {
      return { r: { ok: false, status: 0 } as Response, j: { error: 'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.' } };
    }
  };
  const toLogin = (msg: string) => { setStep(1); setErr(msg); setNote(''); };

  const signIn = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    // Nilai diambil juga dari DOM: isian autofill/password manager atau ketikan sebelum hidrasi selesai
    // tidak selalu memicu onChange, sehingga state React bisa masih kosong.
    const u = user || userRef.current?.value || '', pw = pass || passRef.current?.value || '';
    if (!u.trim()) return setErr('Username wajib diisi.');
    if (!pw) return setErr('Password wajib diisi.');
    setBusy(true);
    const { r, j } = await post('/api/auth/login', { metode: prov || undefined, tipe, user: u, pass: pw }).finally(() => setBusy(false));
    if (!r.ok) { setErr(j.error || 'Gagal masuk.'); if (r.status === 429) setPass(''); return; }
    setErr(''); setPass(''); setShow(false); setAkun(j.akun || u.trim()); setNote(''); setBarKey(k => k + 1); setStep(2); focus();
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
      if (j.stale) setBarKey(k => k + 1);
      return focus();
    }
    setErr(''); setStep(3);
    try { sessionStorage.setItem('dots_welcome', j.nama); } catch { /* abaikan */ }
    setTimeout(() => { window.location.href = '/dashboard'; }, 700);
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

  const pick = (p: Provider | null) => { setProv(p); setErr(''); setUser(''); setPass(''); setShow(false); if (p) setTimeout(() => userRef.current?.focus(), 30); };
  const demoAll = demo.filter(c => c.status === tipe), demoUsers = demoAll.slice(0, 8); // admin & kurir tampil lebih dulu
  const pickTipe = (t: 'TKO' | 'TKNO') => { setTipe(t); setProv(null); setErr(''); setUser(''); setPass(''); setShow(false); };
  const errBox = err ? <div className="au-err" role="alert">{err}</div> : null;
  const terms = <p className="au-terms">By continuing, you agree to our Terms of Service and Privacy Policy</p>;

  const credForm = (t: 'TKO' | 'TKNO' | null = null) => { const tkno = !!t; return (
    <>
      <label className="au-f">
        <span>{t ? 'Username ' + t : 'Username'}</span>
        <input ref={userRef} value={user} placeholder={tkno ? 'Masukkan username Anda' : 'Username'} autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={e => setUser(e.target.value)} />
      </label>
      <label className="au-f">
        <span>Password</span>
        <span className="au-pw">
          <input ref={passRef} type={show ? 'text' : 'password'} value={pass} placeholder={tkno ? 'Masukkan password Anda' : 'Password'} autoComplete="current-password" onChange={e => setPass(e.target.value)} />
          <button type="button" className="au-eye" onClick={() => setShow(s => !s)} aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={show}><Eye off={show} /></button>
        </span>
      </label>
      {errBox}
      <button className={`au-btn${tkno ? ' dk' : ''}`} type="submit" disabled={busy} aria-busy={busy}>{busy ? <><span className="au-spin" aria-hidden="true" />Memproses…</> : tkno ? 'Sign In' : 'Sign in'}</button>
    </>
  ); };
  const demoBox = showDemo && demoUsers.length ? <div className="au-demo">Simulasi · password <b>{DEMO_PASSWORD}</b> · {demoUsers.map((c, i) => <React.Fragment key={c.user}>{i > 0 && ', '}
    <button type="button" className="lnk" onClick={() => { setUser(c.user); setPass(DEMO_PASSWORD); setErr(''); }}>{c.user}</button></React.Fragment>)}{demoAll.length > demoUsers.length ? <> · +{demoAll.length - demoUsers.length} akun lain (lihat README)</> : null}</div> : null;

  return (
    <div className="au">
      <header className="au-brand">
        <h1>KUJANG ID</h1>
        <p>Identity Provider</p>
      </header>

      {step === 2 && <VerificationBar key={barKey} onExpired={toLogin} onRotate={() => { clearOtp(); setNote('Nomor baru diterbitkan. Nomor sebelumnya sudah tidak berlaku.'); focus(); }} />}

      <main className="au-card">
        {step === 1 && !prov && <form onSubmit={signIn} noValidate>
          <h2>Sign in</h2>
          <p className="au-sub">Masuk ke DOTS, sistem pelacakan dokumen digital PT Pupuk Kujang.</p>
          <p className="au-lbl" id="tipe-l">Pilih tipe akun</p>
          <div className="au-seg" role="radiogroup" aria-labelledby="tipe-l">
            {(['TKO', 'TKNO'] as const).map(t => <button key={t} type="button" role="radio" aria-checked={tipe === t} className={tipe === t ? 'on' : ''} onClick={() => pickTipe(t)}>{t}</button>)}
          </div>
          {tipe === 'TKO' ? <>
            <div className="au-tk"><b>Tenaga Kerja Organik</b><span>Gunakan username &amp; password akun KUJANG ID Anda.</span></div>
            {credForm('TKO')}
            <div className="au-or"><span>atau masuk melalui</span></div>
            <div className="au-sso">
              {LOGIN_PROVIDERS.map(p => (
                <button key={p} type="button" className="au-sbtn" onClick={() => pick(p)}>
                  <span className={`au-mk ${PROV[p].tone}`} aria-hidden="true">{PROV[p].mark}</span>Sign in with {PROV[p].label}
                </button>))}
            </div>
          </> : <>
            <div className="au-tk"><b>Tenaga Kerja Non-Organik</b><span>Gunakan username &amp; password dari IT Support.</span></div>
            {credForm('TKNO')}
          </>}
          <p className="au-help">Lupa password? <b>Hubungi IT Support ext. 1234</b></p>
          {terms}
          {demoBox}
        </form>}

        {step === 1 && prov && <form onSubmit={signIn} noValidate>
          <h2 className="au-ph">Sign in with<span>{PROV[prov].label}</span></h2>
          <p className="au-sub">Please enter your credentials below</p>
          <p className="au-info"><Info /><span>{PROV[prov].info}</span></p>
          {credForm()}
          <BackBtn className="au-backlink" onClick={() => pick(null)} />
          {terms}
          {demoBox}
        </form>}

        {step === 2 && <div>
          <BackBtn className="au-backlink au-backtop" onClick={back} />
          <h2>Verifikasi</h2>
          <p className="au-sub">Ketik nomor 6 digit pada pop-up di atas{akun ? <> untuk akun <b>{akun}</b></> : null}.</p>
          <div className="otp au-otp">{[0, 1, 2, 3, 4, 5].map(i => <input key={i} className="ob" ref={el => { otp.current[i] = el; }} maxLength={1} inputMode="numeric" pattern="[0-9]*"
            autoComplete={i ? 'off' : 'one-time-code'} aria-label={'Digit ' + (i + 1)} onFocus={e => { if (window.innerWidth < 768) setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250); }} onChange={e => otpIn(e.target, i)} onKeyDown={e => otpKey(e, i)} onPaste={otpPaste} />)}</div>
          {errBox}
          {!err && note && <p className="au-note" role="status">{note}</p>}
          <button className="au-btn" type="button" onClick={verify} disabled={busy} aria-busy={busy}>{busy ? <><span className="au-spin" aria-hidden="true" />Memverifikasi…</> : 'Verifikasi & Masuk'}</button>
          <p className="au-terms">Nomor berganti tiap 60 detik · maks. 3× salah · <button type="button" className="lnk" onClick={restart}>Sesi baru</button></p>
        </div>}

        {step === 3 && <div className="au-done" role="status"><div className="sp" /><b>Menghubungkan ke DOTS…</b></div>}
      </main>
    </div>
  );
}
