'use client';
import React, { Fragment, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ic } from '../lib/icons';
import { useDots, type ReviewOpts } from './ctx';
import { Badge, Conf, Steps } from './ui';
import { ACT, ALASAN, canDo, fmt, isSec, nextDocId, resolveId } from '../lib/shared';
import { camErr, decodeQrFromFile, faceMsg, openStream, shrink, startFaceScan, startQrScan, stopStream, type FaceState } from './camera';

/* ---------- kamera ---------- */
export { camErr };

/** Kamera pemindai QR yang benar-benar membaca isi QR (BarcodeDetector atau jsQR). */
export function QrCamera({ onCode, caption }: { onCode: (text: string) => string | null | void; caption?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  const cap = caption || 'Arahkan kamera ke QR Code pada stiker dokumen.';
  const [round, setRound] = useState(0);
  useEffect(() => {
    let dead = false, s: MediaStream | null = null, stopScan: (() => void) | null = null, retry: any = null;
    (async () => {
      try {
        s = await openStream('environment');
        if (dead) return stopStream(s);
        const v = video.current!; v.srcObject = s; await v.play();
        stopScan = startQrScan(v, text => {
          const problem = onCode(text.trim());
          if (problem) { setErr(problem); retry = setTimeout(() => !dead && setRound(r => r + 1), 1500); } // pindai ulang
        });
      } catch (e) { stopStream(s); setErr(camErr(e)); }
    })();
    return () => { dead = true; clearTimeout(retry); stopScan?.(); stopStream(s); };
  }, [round]); // eslint-disable-line react-hooks/exhaustive-deps
  const fromFile = async (inp: HTMLInputElement) => {
    const f = inp.files?.[0]; inp.value = ''; if (!f) return;
    const t = await decodeQrFromFile(f).catch(() => null);
    if (!t) return setErr('QR Code tidak terbaca dari gambar. Pastikan gambar jelas dan tidak buram.');
    const problem = onCode(t.trim()); if (problem) setErr(problem);
  };
  return <>
    <div className="cam sc"><video ref={video} playsInline muted /><div className="frm"><i /><i /><i /><i /></div><div className="sl" /><div className="cap">{err ? 'Pindai ulang...' : cap}</div></div>
    {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
    <div className="acts" style={{ marginTop: 8 }}>
      <label className="btn o sm">{ic('upload')}Baca dari gambar<input type="file" accept="image/*" hidden onChange={e => fromFile(e.target)} /></label>
    </div>
  </>;
}

/** Kamera scan wajah: foto hanya diambil otomatis bila wajah benar-benar terdeteksi. */
export function FaceCamera({ onCapture, onError }: { onCapture: (img: string) => void; onError: (msg: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<FaceState>({ kind: 'loading' });
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useEffect(() => {
    let dead = false, s: MediaStream | null = null, stopScan: (() => void) | null = null;
    (async () => {
      try {
        s = await openStream('user');
        if (dead) return stopStream(s);
        const v = video.current!; v.srcObject = s; await v.play();
        stopScan = startFaceScan(v, {
          onState: x => !dead && setState(x),
          onBox: x => !dead && setBox(x),
          onCapture: img => { if (!dead) onCapture(img); },
          onError: e => { if (!dead) onError(camErr(e)); },
        });
      } catch (e) { stopStream(s); if (!dead) onError(camErr(e)); }
    })();
    return () => { dead = true; stopScan?.(); stopStream(s); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const good = state.kind === 'hold' || state.kind === 'ok';
  return (
    <div className="cam face" style={{ marginTop: 8 }}>
      <video ref={video} playsInline muted style={{ transform: 'scaleX(-1)' }} />
      <div className="oval" />
      {box && <div className={`fbox ${good ? 'ok' : ''}`} style={{ left: (100 - (box.x + box.w) * 100) + '%', top: box.y * 100 + '%', width: box.w * 100 + '%', height: box.h * 100 + '%' }} />}
      {state.kind === 'hold' && <div className="fprog"><i style={{ width: Math.round(state.progress * 100) + '%' }} /></div>}
      <div className={`cap ${good ? 'okc2' : ''}`}>{faceMsg(state)}</div>
    </div>
  );
}

/* ---------- review / konfirmasi ---------- */
export function ReviewModal({ o }: { o: ReviewOpts }) {
  const { closeModal } = useDots();
  return (
    <div className="ov"><div className="mod"><h2>{o.title}</h2><p className="hint">{o.desc}</p>
      <dl className="kv">{o.rows.map((r, i) => <Fragment key={i}><dt>{r[0]}</dt><dd>{r[1]}</dd></Fragment>)}</dl>
      <div className="acts"><button className="btn o" onClick={o.backFn || closeModal}>Periksa kembali</button><button className="btn" onClick={o.okFn}>{o.okLabel || 'Konfirmasi & simpan'}</button></div></div></div>
  );
}

/* ---------- detail dokumen ---------- */
export function DetailModal({ id }: { id: string }) {
  const { getDoc, can, act, closeModal, delDoc, me } = useDots();
  const router = useRouter();
  const d = getDoc(id);
  if (!d) return null;
  const last = d.hist[d.hist.length - 1], a = ['deliver', 'issue', 'confirm'].filter(t => can(t, d));
  return (
    <div className="ov" onClick={e => { if (e.target === e.currentTarget) closeModal(); }}><div className="mod">
      <div className="mh"><div><h2>{d.nama}</h2><div className="dc-h" style={{ marginTop: 6 }}><span className="id">{d.id}</span><Badge d={d} /><Conf tipe={d.tipe} /></div></div>
        <button className="x" onClick={closeModal} aria-label="Tutup">{ic('x')}</button></div>
      <Steps d={d} full />
      {d.alasan && <div className="note w">{ic('alert')}<span><b>Belum berhasil diterima:</b> {d.alasan}</span></div>}
      <dl className="kv">
        <dt>Pengirim</dt><dd>{d.pengirim}</dd>
        <dt>Penerima</dt><dd>{d.penerima} ({d.deptTujuan})</dd>
        <dt>Lokasi saat ini</dt><dd>{d.lokasi}</dd>
        <dt>Jenis dokumen</dt><dd>{d.jenis || '-'}</dd>
        <dt>Kurir</dt><dd>{d.kurir ? d.kurir + ' (ID ' + d.kurirId + ')' : 'Belum ada kurir'}</dd>
        <dt>Metode registrasi</dt><dd>{d.metode === 'QR' ? 'Scan QR Code' : 'Buat ID Otomatis'}{d.qr && d.qr !== d.id ? ' · ' + d.qr : ''}</dd>
        <dt>Departemen asal</dt><dd>{d.deptAsal}</dd>
        <dt>Dicatat terakhir oleh</dt><dd>{last.oleh} ({last.peran}) · {fmt(last.t)}</dd>
        <dt>Catatan</dt><dd>{d.catatan || '-'}</dd>
      </dl>
      <h3>Riwayat perpindahan</h3>
      <ul className="tl">{[...d.hist].reverse().map((h, i) => (
        <li key={i}><b>{h.aksi}</b><small>{h.ket}</small><small>{h.oleh} ({h.peran}) · {fmt(h.t)}</small>
          {h.wajah && <img className="ev" src={h.wajah} alt="Verifikasi wajah" />}{h.foto && <img className="ev" src={h.foto} alt="Bukti foto dokumen" />}</li>))}</ul>
      <div className="acts">
        {a.map(t => <button key={t} className="btn" onClick={() => act(t, d.id)}>{ACT[t].btn}</button>)}
        {canDo('manage', d, me) && <>
          <button className="btn o" onClick={() => { closeModal(); router.push('/registration?edit=' + d.id); }}>{ic('edit')}Edit</button>
          <button className="btn o" onClick={() => delDoc(d.id)}>{ic('trash')}Hapus</button></>}
        <button className="btn o" onClick={closeModal}>Tutup</button>
      </div>
    </div></div>
  );
}

/* ---------- bukti penyerahan (scan wajah untuk Rahasia + foto dokumen + verifikasi QR) ---------- */
export function EvidenceModal({ id }: { id: string }) {
  const { getDoc, ev, setEv, closeModal, openModal, askReview, api, refresh, toast } = useDots();
  const d = getDoc(id);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  // kamera biasa hanya untuk foto dokumen (wajah & QR punya komponen sendiri)
  useEffect(() => {
    if (ev.cam !== 'foto') return;
    let dead = false;
    (async () => {
      try {
        const s = await openStream('environment');
        if (dead) return stopStream(s);
        stream.current = s;
        if (video.current) { video.current.srcObject = s; await video.current.play(); }
      } catch (e) {
        setEv(x => ({ ...x, cam: null, err: { ...x.err, foto: camErr(e) + ' Gunakan Unggah Foto.' } }));
      }
    })();
    return () => { dead = true; stopStream(stream.current); stream.current = null; };
  }, [ev.cam]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return null;
  const sec = isSec(d);
  const camOpen = (k: 'foto' | 'wajah' | 'qr') => setEv(x => ({ ...x, cam: k, err: { ...x.err, [k]: '' } }));
  const camClose = () => setEv(x => ({ ...x, cam: null }));
  const shot = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return toast('Kamera belum siap.', 'err');
    const img = shrink(v, v.videoWidth, v.videoHeight);
    setEv(x => ({ ...x, foto: img, cam: null, err: { ...x.err, foto: '' } }));
  };
  const fileGet = (inp: HTMLInputElement) => {
    const f = inp.files?.[0]; if (!f) return;
    const bad = (m: string) => setEv(x => ({ ...x, err: { ...x.err, foto: m } }));
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return bad('File harus berupa gambar (JPG, PNG, atau WEBP).');
    if (f.size > 8e6) return bad('Ukuran file maksimal 8 MB.');
    const img = new Image(), u = URL.createObjectURL(f);
    img.onload = () => { const s = shrink(img, img.width, img.height); URL.revokeObjectURL(u); setEv(x => ({ ...x, foto: s, err: { ...x.err, foto: '' } })); };
    img.onerror = () => bad('Gambar tidak dapat dibaca.');
    img.src = u;
  };
  const clear = (k: 'foto' | 'wajah' | 'qr') => setEv(x => ({ ...x, [k]: null }));
  const qrOk = (code: string) => { const c = code.toUpperCase(); return c === d.id || (!!d.qr && c === d.qr.toUpperCase()); };
  const onQr = (code: string) => {
    if (!qrOk(code)) return 'QR terbaca "' + code.slice(0, 40) + '" tidak cocok dengan dokumen ' + d.id + '. Pastikan dokumen yang diserahkan benar.';
    setEv(x => ({ ...x, qr: code.toUpperCase(), cam: null, err: { ...x.err, qr: '' } }));
    return null;
  };
  const review = () => {
    const err: Record<string, string> = {};
    if (sec && !ev.wajah) err.wajah = 'Scan wajah wajib dilakukan sampai wajah terdeteksi.';
    if (!ev.foto) err.foto = 'Foto dokumen wajib diambil atau diunggah.';
    if (Object.keys(err).length) return setEv(x => ({ ...x, err }));
    setEv(x => ({ ...x, err: {}, cam: null }));
    const im = (s: string) => <img className="ev big" src={s} alt="" />;
    askReview({
      title: 'Periksa kembali bukti', desc: 'Pastikan bukti sudah benar.',
      rows: [['ID Dokumen', <b key="id" className="id">{d.id}</b>], ['Dokumen', d.nama], ['Penerima', d.penerima],
        ['QR dokumen', ev.qr ? <span className="okt">{ic('check')} Cocok ({ev.qr})</span> : 'Tidak dipindai'],
        ...(sec ? [['Scan wajah', im(ev.wajah!)] as [React.ReactNode, React.ReactNode]] : []), ['Foto Dokumen', im(ev.foto!)]],
      okLabel: 'Konfirmasi penyerahan',
      backFn: () => openModal(<EvidenceModal id={id} />),
      okFn: async () => {
        try {
          await api('POST', `/api/docs/${id}/action`, { type: 'deliver', foto: ev.foto, wajah: sec ? ev.wajah : null, qr: ev.qr || null });
          closeModal(); await refresh(); toast(ACT.deliver.t + ' berhasil untuk ' + id + '.');
        } catch (e: any) { toast(e.message, 'err'); }
      },
    });
  };

  const wajahBlk = (
    <div className={`ebk ${ev.err.wajah ? 'bad' : ''}`}><b>1. Scan Wajah Penerima</b>
      <p className="hint">Kamera depan. Foto diambil otomatis setelah satu wajah terdeteksi jelas di tengah bingkai.</p>
      {ev.cam === 'wajah' ? <>
        <FaceCamera
          onCapture={img => setEv(x => ({ ...x, wajah: img, cam: null, err: { ...x.err, wajah: '' } }))}
          onError={m => setEv(x => ({ ...x, cam: null, err: { ...x.err, wajah: m + ' Status tetap Menunggu.' } }))} />
        <div className="acts" style={{ marginTop: 8 }}><button className="btn o sm" onClick={camClose}>Batal</button></div></>
        : ev.wajah ? <>
          <img className="ev big" src={ev.wajah} alt="Scan wajah penerima" />
          <div className="okt" style={{ marginTop: 6 }}>{ic('check')} Wajah terdeteksi</div>
          <div className="acts" style={{ marginTop: 8 }}><button className="btn o sm" onClick={() => { clear('wajah'); camOpen('wajah'); }}>Ulangi</button></div></>
          : <div className="acts" style={{ marginTop: 8 }}><button className="btn o sm" onClick={() => camOpen('wajah')}>{ic('camera')}Mulai Scan Wajah</button></div>}
      {ev.err.wajah && <div className="err">{ev.err.wajah}</div>}
    </div>
  );
  const qrBlk = (
    <div className="ebk"><b>Verifikasi QR Dokumen <span className="hint">(disarankan)</span></b>
      <p className="hint">Pindai QR pada stiker dokumen untuk memastikan dokumen fisik yang diserahkan adalah {d.id}.</p>
      {ev.cam === 'qr' ? <>
        <QrCamera onCode={onQr} caption={'Arahkan ke QR dokumen ' + d.id} />
        <div className="acts" style={{ marginTop: 8 }}><button className="btn o sm" onClick={camClose}>Batal</button></div></>
        : ev.qr ? <div className="okt" style={{ marginTop: 6 }}>{ic('check')} QR cocok: {ev.qr} <button className="lnk" onClick={() => clear('qr')}>Ulangi</button></div>
          : <div className="acts" style={{ marginTop: 8 }}><button className="btn o sm" onClick={() => camOpen('qr')}>{ic('qr')}Scan QR Dokumen</button></div>}
    </div>
  );
  const fotoBlk = (
    <div className={`ebk ${ev.err.foto ? 'bad' : ''}`}><b>{(sec ? '2. ' : '') + 'Foto Dokumen'}</b><p className="hint">Ambil foto atau unggah file.</p>
      {ev.cam === 'foto' ? <>
        <div className="cam" style={{ marginTop: 8 }}><video ref={video} playsInline muted /></div>
        <div className="acts" style={{ marginTop: 8 }}><button className="btn sm" onClick={shot}>{ic('camera')}Ambil Foto</button>
          <button className="btn o sm" onClick={camClose}>Batal</button></div></>
        : ev.foto ? <>
          <img className="ev big" src={ev.foto} alt="Foto dokumen" />
          <div className="acts" style={{ marginTop: 8 }}><button className="btn o sm" onClick={() => clear('foto')}>Ulangi</button></div></>
          : <div className="acts" style={{ marginTop: 8 }}>
            <button className="btn o sm" onClick={() => camOpen('foto')}>{ic('camera')}Buka Kamera</button>
            <label className="btn o sm">{ic('upload')}Unggah Foto<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => fileGet(e.target)} /></label></div>}
      {ev.err.foto && <div className="err">{ev.err.foto}</div>}
    </div>
  );
  return (
    <div className="ov"><div className="mod">
      <div className="mh"><div><h2>Bukti Penyerahan</h2><p className="hint">{d.id} · {d.nama} → {d.penerima}</p><div style={{ marginTop: 4 }}><Conf tipe={d.tipe} /></div></div>
        <button className="x" onClick={closeModal} aria-label="Tutup">{ic('x')}</button></div>
      <div className={`note ${sec ? 'r' : ''}`}>{ic(sec ? 'lock' : 'info')}<span>{sec ? 'Rahasia: wajib scan wajah & foto dokumen.' : 'Umum: cukup foto dokumen.'}</span></div>
      {sec && wajahBlk}
      {fotoBlk}
      {qrBlk}
      <div className="acts"><button className="btn o" onClick={closeModal}>Batal</button><button className="btn" onClick={review}>Pratinjau Data{ic('arrow')}</button></div>
    </div></div>
  );
}

/* ---------- catat dokumen belum diterima ---------- */
export function IssueModal({ id, init }: { id: string; init?: { a: string; c: string } }) {
  const { getDoc, openDetail, askReview, openModal, api, closeModal, refresh, toast } = useDots();
  const [a, setA] = useState(init?.a || ''), [c, setC] = useState(init?.c || ''), [err, setErr] = useState('');
  const d = getDoc(id);
  if (!d) return null;
  const review = () => {
    const cc = c.trim();
    if (!a) return setErr('Pilih alasan terlebih dahulu.');
    if (a === 'Lainnya' && !cc) return setErr('Isi catatan jika memilih Lainnya.');
    askReview({
      title: 'Periksa kembali', desc: 'Pastikan alasan sudah benar.',
      rows: [['ID Dokumen', <b key="id" className="id">{d.id}</b>], ['Penerima', d.penerima], ['Alasan', a], ['Catatan', cc || '-']],
      okLabel: 'Simpan catatan', backFn: () => openModal(<IssueModal id={id} init={{ a, c: cc }} />),
      okFn: async () => {
        try {
          await api('POST', `/api/docs/${id}/action`, { type: 'issue', alasan: a + (cc ? ' – ' + cc : '') });
          closeModal(); await refresh(); toast(ACT.issue.t + ' berhasil untuk ' + id + '.');
        } catch (e: any) { toast(e.message, 'err'); }
      },
    });
  };
  return (
    <div className="ov"><div className="mod"><h2>Catat Dokumen Belum Diterima</h2><p className="hint">{d.id} · {d.nama}. Status tetap Menunggu.</p>
      <div className="f" style={{ marginTop: 12 }}><label>Alasan</label>
        <select value={a} onChange={e => setA(e.target.value)}><option value="">Pilih alasan</option>{ALASAN.map(x => <option key={x} value={x}>{x}</option>)}</select>
        <div className="err">{err}</div></div>
      <div className="f" style={{ marginTop: 10 }}><label>Catatan</label><textarea rows={2} value={c} onChange={e => setC(e.target.value)} /></div>
      <div className="acts"><button className="btn o" onClick={() => openDetail(id)}>Batal</button><button className="btn" onClick={review}>Tinjau data</button></div></div></div>
  );
}

/* ---------- kirim ke kurir ---------- */
export function KurirModal({ id }: { id: string }) {
  const { getDoc, st, closeModal, api, refresh, toast } = useDots();
  const [kid, setKid] = useState(''), [err, setErr] = useState('');
  const d = getDoc(id);
  if (!d) return null;
  const k = st.kurirs.find(x => x.id === kid);
  const send = async () => {
    if (!k) return setErr('Pilih kurir terlebih dahulu.');
    try {
      await api('POST', `/api/docs/${id}/action`, { type: 'pickup', kurirId: k.id });
      closeModal(); await refresh(); toast('Dokumen ' + id + ' dikirim ke ' + k.nama + '.');
    } catch (e: any) { toast(e.message, 'err'); }
  };
  return (
    <div className="ov"><div className="mod sm"><div className="mh"><h2>Kirim ke Kurir</h2><button className="x" onClick={closeModal} aria-label="Tutup">{ic('x')}</button></div>
      <p className="hint">{d.id} · {d.nama} → {d.penerima}</p>
      {st.kurirs.length ? <>
        <div className="f" style={{ marginTop: 12 }}><label>Nama Kurir <span className="req">*</span></label>
          <select value={kid} onChange={e => { setKid(e.target.value); setErr(''); }}><option value="">Pilih kurir</option>{st.kurirs.map(x => <option key={x.id} value={x.id}>{x.nama} · {x.id}</option>)}</select>
          <div className="err">{err}</div></div>
        <div className="note">{ic('info')}<span>{k ? 'ID ' + k.id + ' · ' + k.hp + '. ' : ''}Dokumen langsung diantar, tanpa konfirmasi ulang.</span></div>
        <div className="acts"><button className="btn o" onClick={closeModal}>Batal</button><button className="btn" onClick={send}>Kirim ke Kurir</button></div></>
        : <div className="empty"><div className="eb">{ic('user')}</div><b>Belum ada kurir</b><span className="hint">Tambahkan di Master Kurir.</span></div>}
    </div></div>
  );
}

/* ---------- pemindai QR (registrasi) ---------- */
export function ScanModal({ onUse }: { onUse: (r: { qr: string; nama?: string; tipe?: string }) => void }) {
  const { docs, st, closeModal } = useDots();
  const [step, setStep] = useState<'start' | 'cam' | 'result'>('start');
  const [res, setRes] = useState<{ id: string; qr: string; ext: boolean; meta: { nama: string; tipe: string } | null } | null>(null);

  const got = (code: string) => {
    const c = String(code).trim().toUpperCase(), x = resolveId({ metode: 'QR', qr: c }, docs, () => nextDocId(docs.map(d => d.id)));
    if (x.err) return x.err;
    setRes({ id: x.id!, qr: c, ext: c !== x.id, meta: st.stikers[c] || null }); setStep('result');
    return null;
  };
  return (
    <div className="ov"><div className="mod sm"><div className="mh"><h2>Pemindai QR Code</h2><button className="x" onClick={closeModal} aria-label="Tutup">{ic('x')}</button></div>
      {step === 'start' && <>
        <p className="hint c" style={{ marginTop: 6 }}>Arahkan kamera ke stiker dokumen.</p><div className="qrc">{ic('qr')}</div>
        <button className="btn" style={{ width: '100%', padding: 12 }} onClick={() => setStep('cam')}>{ic('camera')}Buka Kamera</button>
        <div className="note" style={{ marginTop: 14 }}>{ic('info')}<span>Izinkan akses kamera di browser. QR dibaca otomatis.</span></div></>}
      {step === 'cam' && <>
        <QrCamera onCode={got} />
        <div className="acts" style={{ marginTop: 12 }}><button className="btn o" onClick={closeModal}>Tutup</button></div></>}
      {step === 'result' && res && <>
        <div className="okc">{ic('check')}</div><h3 className="c" style={{ fontSize: 18, margin: '0 0 4px' }}>QR Code Berhasil Dipindai</h3>
        <p className="hint c">{res.meta ? 'Data ditemukan. Lanjut isi form.' : 'ID terbaca. Lanjut isi form.'}</p>
        <dl className="kv res"><dt>ID Dokumen</dt><dd><b>{res.id}</b></dd>{res.ext && <><dt>Kode QR</dt><dd>{res.qr}</dd></>}
          <dt>Nama Dokumen</dt><dd>{res.meta ? res.meta.nama : '-'}</dd><dt>Jenis Dokumen</dt><dd>{res.meta ? res.meta.tipe : '-'}</dd>
          <dt>Tanggal Registrasi</dt><dd>{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</dd></dl>
        <button className="btn" style={{ width: '100%', padding: 12 }} onClick={() => { onUse({ qr: res.qr, nama: res.meta?.nama, tipe: res.meta?.tipe }); closeModal(); }}>Gunakan Data Ini</button>
        <button className="btn o" style={{ width: '100%', marginTop: 8 }} onClick={() => setStep('cam')}>Scan Ulang</button></>}
    </div></div>
  );
}

/* ---------- pengaturan Telegram (penautan akun untuk OTP login) ---------- */
type TgStatus = { linked: boolean; username: string | null; linkedAt: string | null; bot: string };
export function TelegramModal() {
  const { api, closeModal, toast } = useDots();
  const [s, setS] = useState<TgStatus | null>(null), [code, setCode] = useState<{ code: string; deepLink: string; left: number } | null>(null);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [confirmUnlink, setConfirmUnlink] = useState(false);
  const load = async () => { try { setS(await api('GET', '/api/telegram/link')); } catch (e: any) { setErr(e.message); } };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!code || code.left <= 0) return;
    const t = setTimeout(() => setCode(c => c && { ...c, left: c.left - 1 }), 1000);
    return () => clearTimeout(t);
  }, [code]);
  const gen = async () => {
    setBusy(true); setErr('');
    try { const j = await api('POST', '/api/telegram/link'); setCode({ code: j.code, deepLink: j.deepLink, left: j.expiresIn }); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const doUnlink = async () => {
    setBusy(true); setErr('');
    try { await api('DELETE', '/api/telegram/link'); setConfirmUnlink(false); setCode(null); await load(); toast('Tautan Telegram diputus.'); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const mm = (n: number) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  return (
    <div className="ov"><div className="mod"><h2>Telegram (OTP Login)</h2>
      <p className="hint">Kode verifikasi login DOTS dikirim lewat bot <b>@{s?.bot || 'DOTS_Verification_Bot'}</b> ke akun Telegram yang tertaut.</p>
      {!s ? <div className="empty"><div className="sp" style={{ margin: '0 auto' }} /></div> : <>
        <dl className="kv"><dt>Status</dt><dd><b>{s.linked ? 'Tertaut' : 'Belum tertaut'}</b></dd>
          {s.linked && <><dt>Akun Telegram</dt><dd>{s.username ? '@' + s.username : '(tanpa username)'}</dd>
            <dt>Sejak</dt><dd>{s.linkedAt ? new Date(s.linkedAt).toLocaleString('id-ID') : '-'}</dd></>}</dl>
        {code && <div className="note" style={{ display: 'block', margin: '10px 0' }}>
          {code.left > 0 ? <>Kirim ke bot: <b className="mono">/link {code.code}</b><br />Berlaku <b className="mono">{mm(code.left)}</b>, sekali pakai. Setelah itu bagikan nomor telepon saat diminta bot.<br />
            <a className="lnk" href={code.deepLink} target="_blank" rel="noopener noreferrer">Buka @{s.bot}</a></> : <b>Kode kedaluwarsa. Buat kode baru.</b>}</div>}
        {confirmUnlink && <div className="note w" style={{ display: 'block', margin: '10px 0' }}>Putuskan tautan? Login berikutnya harus menautkan Telegram lagi.</div>}
      </>}
      {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
      <div className="acts">
        <button className="btn o" onClick={closeModal}>Tutup</button>
        {s?.linked && (confirmUnlink
          ? <button className="btn o" disabled={busy} onClick={doUnlink}>Ya, putuskan</button>
          : <button className="btn o" disabled={busy} onClick={() => setConfirmUnlink(true)}>Putuskan</button>)}
        {s && <button className="btn" disabled={busy} onClick={() => { setConfirmUnlink(false); gen(); }}>{s.linked ? 'Ganti akun Telegram' : 'Buat kode penautan'}</button>}
        {code && <button className="btn o" disabled={busy} onClick={load}>Cek status</button>}
      </div></div></div>
  );
}
