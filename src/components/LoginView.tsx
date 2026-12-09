'use client';
import React, { useEffect, useRef, useState } from 'react';
import { ic } from '../lib/icons';
import { DEMO_PASSWORD, mmss } from '../lib/shared';

const T = ['Pilih akun', 'Verifikasi OTP', 'Masuk KUJANG ID'];

export default function LoginView({ demo, showDemo }: { demo: { user: string; status: string }[]; showDemo: boolean }) {
  const [step, setStep] = useState(1), [tipe, setTipe] = useState<'TKO' | 'TKNO'>('TKO'), [metode, setMetode] = useState('Identik / PI Smart');
  const [user, setUser] = useState(''), [pass, setPass] = useState(''), [err, setErr] = useState(''), [hp, setHp] = useState(''), [cd, setCd] = useState(0);
  const [busy, setBusy] = useState(false);
  // Telegram linking (first login): one-time code shown after the password step.
  const [link, setLink] = useState<{ code: string; bot: string; deepLink: string } | null>(null), [linkCd, setLinkCd] = useState(0);
  const passRef = useRef(''); // kept ONLY while the linking step is open, so the user need not retype it
  const linkT = useRef<any>(null);
  const welcome = useRef('');
  const cdT = useRef<any>(null);
  const otp = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => () => { clearInterval(cdT.current); clearInterval(linkT.current); }, []);
  const startLinkCd = (sec: number) => { clearInterval(linkT.current); setLinkCd(sec); linkT.current = setInterval(() => setLinkCd(c => { if (c <= 1) { clearInterval(linkT.current); return 0; } return c - 1; }), 1000); };
  const startCd = (sec = 60) => { clearInterval(cdT.current); setCd(sec); cdT.current = setInterval(() => setCd(c => { if (c <= 1) { clearInterval(cdT.current); return 0; } return c - 1; }), 1000); };
  const focus = (i = 0) => setTimeout(() => otp.current[i]?.focus(), 50);
  const code = () => [0, 1, 2, 3, 4, 5].map(i => otp.current[i]?.value || '').join('');
  const post = async (url: string, body?: any) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); return { r, j: await r.json().catch(() => ({})) }; };

  const signIn = async (password = pass) => {
    if (busy) return; setBusy(true);
    const { r, j } = await post('/api/auth/login', { tipe, user, pass: password }).catch(() => ({ r: { ok: false, status: 0 } as Response, j: { error: 'Tidak dapat terhubung ke server.' } }));
    setBusy(false);
    if (!r.ok) { setErr(j.error || 'Gagal masuk.'); if (r.status === 429 || r.status === 401) { setPass(''); passRef.current = ''; } return; }
    setErr(''); setPass('');
    if (j.needLink) { passRef.current = password; setLink({ code: j.code, bot: j.bot, deepLink: j.deepLink }); startLinkCd(j.expiresIn || 300); setStep(2); return; }
    passRef.current = ''; setLink(null); clearInterval(linkT.current);
    setHp(j.hp || ''); setStep(2); startCd(j.cooldown || 60); focus();
  };
  const verify = async () => {
    const v = code();
    if (v.length < 6) { setErr('Masukkan 6 digit kode OTP.'); return focus(); }
    if (busy) return; setBusy(true);
    const { r, j } = await post('/api/auth/otp', { code: v }); setBusy(false);
    if (!r.ok) {
      // jumlah percobaan dihitung di SERVER; browser hanya menampilkan hasilnya
      if (j.expired || j.locked) { clearInterval(cdT.current); setStep(1); setErr(j.error || 'Silakan login ulang.'); return; }
      otp.current.forEach(el => { if (el) el.value = ''; });
      setErr(j.error || 'Kode OTP salah.'); return focus();
    }
    clearInterval(cdT.current); setErr(''); setStep(3); welcome.current = j.nama;
    try { sessionStorage.setItem('dots_welcome', j.nama); } catch { /* abaikan */ }
    setTimeout(() => { window.location.href = '/dashboard'; }, 1200);
  };
  const resend = async () => {
    const { r, j } = await post('/api/auth/resend');
    if (!r.ok) { if (j.restart || r.status === 410) { setStep(1); setErr(j.error || 'Silakan login ulang.'); return; } setErr(j.error || 'Gagal mengirim ulang kode.'); if (j.retryAfter) startCd(j.retryAfter); return; }
    setErr(''); startCd(j.cooldown || 60); focus();
  };
  const back = () => { clearInterval(cdT.current); clearInterval(linkT.current); passRef.current = ''; setLink(null); setStep(1); setErr(''); };

  const otpIn = (el: HTMLInputElement, i: number) => { el.value = el.value.replace(/\D/g, '').slice(-1); if (el.value && i < 5) otp.current[i + 1]?.focus(); if (i === 5 && code().length === 6) verify(); };
  const otpKey = (e: React.KeyboardEvent<HTMLInputElement>, i: number) => { if (e.key === 'Backspace' && !e.currentTarget.value && i > 0) otp.current[i - 1]?.focus(); if (e.key === 'Enter') verify(); };
  const otpPaste = (e: React.ClipboardEvent) => { e.preventDefault(); const t = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); t.split('').forEach((ch, i) => { if (otp.current[i]) otp.current[i]!.value = ch; }); focus(Math.min(t.length, 5)); };

  const seg = (items: [string, string][], cur: string, fn: (v: any) => void) => (
    <div className="seg2">{items.map(i => <button key={i[0]} type="button" className={cur === i[0] ? 'on' : ''} onClick={() => fn(i[0])}>{i[1]}</button>)}</div>
  );
  const er = err ? <div className={`err ${step === 2 ? 'c' : ''}`} style={{ margin: '-4px 0 12px' }}>{err}</div> : null;
  const tko = tipe === 'TKO', cs = demo.filter(c => c.status === tipe);

  return (
    <div className="lg"><div className="lc">
      <div className="lt">{T.map((t, i) => <span key={t} className={step >= i + 1 ? 'on' : ''}>{t}</span>)}</div>
      {step === 1 && <>
        <div className="klogo">K</div><h1 style={{ textAlign: 'center', letterSpacing: 1 }}>KUJANG ID</h1><p className="hint c" style={{ marginBottom: 18 }}>Identity Provider · PT Pupuk Kujang</p>
        <p className="hint c" style={{ marginBottom: 8 }}>Pilih tipe akun</p>{seg([['TKO', 'TKO'], ['TKNO', 'TKNO']], tipe, v => { setTipe(v); setErr(''); })}
        {tko ? <>
          <div className="dl" style={{ gap: 8, margin: '14px 0' }}>{[['Identik / PI Smart', 'Akun Pupuk Indonesia Group', '#059669'], ['ESS', 'Employee Self Service', '#059669'], ['DOF', 'Digital Office', '#7C3AED']].map(m => (
            <label key={m[0]} className="rd" style={{ borderLeft: `4px solid ${m[2]}` }}><input type="radio" name="mt" checked={metode === m[0]} onChange={() => setMetode(m[0])} /><span><b>{m[0]}</b><small>{m[1]}</small></span></label>))}</div>
          <p className="hint" style={{ fontStyle: 'italic', margin: '-4px 0 14px' }}>Karyawan organik: login lewat salah satu metode di atas.</p></>
          : <><div className="note" style={{ margin: '14px 0' }}><span><b>Tenaga Kerja Non-Organik</b><br />Gunakan username &amp; password dari IT Support.</span></div><div style={{ height: 14 }} /></>}
        <div className="f"><label>Username {tipe}</label><input value={user} placeholder="Masukkan username Anda" autoComplete="username" onChange={e => setUser(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') signIn(); }} /></div>
        <div className="f"><label>Password</label><input type="password" value={pass} placeholder="Masukkan password Anda" autoComplete="current-password" onChange={e => setPass(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') signIn(); }} /></div>{er}
        <button className="btn dk" style={{ width: '100%' }} onClick={() => signIn()} disabled={busy}>Sign In</button>
        <p className="hint c" style={{ marginTop: 12 }}>Lupa password? <b>Hubungi IT Support ext. 1234</b></p>
        {showDemo && <div className="demo">Simulasi · password: <b>{DEMO_PASSWORD}</b><br />Username {tipe}: {cs.map((c, i) => <React.Fragment key={c.user}>{i > 0 && ', '}<button className="lnk" onClick={() => { setUser(c.user); setPass(DEMO_PASSWORD); setErr(''); }}>{c.user}</button></React.Fragment>)}</div>}
        <div className="note w" style={{ display: 'block', marginTop: 14 }}><b>Keamanan akun</b><br />• Terkunci setelah 3× gagal login<br />• Jangan bagikan password/OTP<br />• Terkunci? Hubungi IT ext. 1234</div></>}
      {step === 2 && link && <>
        <button className="back" onClick={back} aria-label="Kembali">{ic('arrow')}</button><div className="wa">{ic('phone')}</div>
        <h2 className="c" style={{ fontSize: 24, marginBottom: 6 }}>Tautkan Telegram</h2>
        <p className="hint c">Kode verifikasi login dikirim lewat bot Telegram <b>@{link.bot}</b>. Tautkan akun Telegram Anda sekali saja.</p>
        <div style={{ textAlign: 'center', margin: '14px 0 6px' }}><b className="mono" style={{ fontSize: 26, letterSpacing: 3, whiteSpace: 'nowrap', userSelect: 'all' }}>{link.code}</b></div>
        <p className="hint c" style={{ marginBottom: 10 }}>{linkCd > 0 ? <>Berlaku <b className="mono">{mmss(linkCd)}</b> · sekali pakai</> : <b>Kode kedaluwarsa. Tekan Kembali lalu login ulang.</b>}</p>
        <a className="btn" style={{ width: '100%', padding: 12, margin: '0 0 8px', justifyContent: 'center' }} href={link.deepLink} target="_blank" rel="noopener noreferrer">Buka @{link.bot}</a>
        <ol className="hint" style={{ margin: '0 0 10px 18px', lineHeight: 1.6 }}>
          <li>Buka bot lalu kirim <b className="mono">/link {link.code}</b> (atau tekan tombol di atas lalu <b>Start</b>).</li>
          <li>Tekan <b>📱 Bagikan Nomor Telepon</b> di bot (nomor harus sama dengan nomor HP terdaftar).</li>
          <li>Setelah bot menjawab “berhasil ditautkan”, tekan tombol di bawah.</li>
        </ol>{er}
        <button className="btn dk" style={{ width: '100%', padding: 12 }} disabled={busy || linkCd === 0} onClick={() => signIn(passRef.current)}>Saya sudah menautkan, kirim kode OTP</button></>}
      {step === 2 && !link && <>
        <button className="back" onClick={back} aria-label="Kembali">{ic('arrow')}</button><div className="wa">{ic('phone')}</div>
        <h2 className="c" style={{ fontSize: 24, marginBottom: 6 }}>Verifikasi</h2>
        <p className="hint c">Kode OTP dikirim lewat <b>Telegram</b> (bot DOTS Verification) ke akun yang tertaut dengan nomor <b>{hp}</b>. Masukkan 6 digit kode di bawah ini.</p>
        <div className="otp">{[0, 1, 2, 3, 4, 5].map(i => <input key={i} className="ob" ref={el => { otp.current[i] = el; }} maxLength={1} inputMode="numeric" autoComplete={i ? 'off' : 'one-time-code'} aria-label={'Digit ' + (i + 1)}
          onChange={e => otpIn(e.target, i)} onKeyDown={e => otpKey(e, i)} onPaste={otpPaste} />)}</div>{er}
        <p className="hint c" style={{ marginBottom: 14 }}>{cd > 0 ? <>Kirim ulang dalam <b className="mono">{mmss(cd)}</b></> : <button className="lnk" onClick={resend}>Kirim Ulang Kode</button>}</p>
        <button className="btn" style={{ width: '100%', padding: 12 }} onClick={verify} disabled={busy}>Verifikasi &amp; Masuk KUJANG ID</button>
        <div className="demo" style={{ marginTop: 14 }}><b style={{ color: 'var(--tx)' }}>Kode berlaku 5 menit · maks. 3× salah</b><br />Tidak menerima kode? Pastikan bot tidak diblokir. Hubungi IT Support ext. 1234.</div></>}
      {step === 3 && <div className="empty"><div className="sp" style={{ margin: '0 auto 14px' }} /><b>Menghubungkan ke KUJANG ID...</b></div>}
      {showDemo && <p className="hint c" style={{ marginTop: 14 }}>Mode simulasi.</p>}
    </div></div>
  );
}
