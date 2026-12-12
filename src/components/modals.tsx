'use client';
import React, { Fragment, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ic } from '../lib/icons';
import { useDots, type ReviewOpts } from './ctx';
import { Badge, Conf, Steps } from './ui';
import { ACT, ALASAN, canDo, fmt, isSec, nextDocId, resolveId } from '../lib/shared';
import { camErr, faceMsg, openStream, shrink, startFaceScan, stopStream, type FaceState } from './camera';
import { codeFromScan, decodeImageFile, formatLabel, startBarcodeScan, type ScanHit } from './barcode';

/* ---------- kamera ---------- */
export { camErr };

type ScanSt = { k: 'starting' } | { k: 'scanning'; engine: string } | { k: 'error'; msg: string; retry: boolean } | { k: 'pick'; hits: ScanHit[] } | { k: 'ok'; hit: ScanHit } | { k: 'paused' };

/**
 * Kamera pemindai barcode multi-format (QR, Data Matrix, Code 128/39/93, EAN-13/8, UPC-A/E, ITF, Codabar, PDF417, Aztec).
 * onCode mengembalikan pesan masalah (mis. format kode tidak valid) atau null bila diterima.
 * Kamera dimatikan saat komponen dilepas (modal ditutup), saat kode diterima, dan saat tab disembunyikan.
 */
export function BarcodeCamera({ onCode }: { onCode: (hit: ScanHit) => string | null | void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [st, setSt] = useState<ScanSt>({ k: 'starting' });
  const [warn, setWarn] = useState('');
  const [round, setRound] = useState(0);
  const live = st.k === 'starting' || st.k === 'scanning';

  const accept = (hit: ScanHit) => {
    const problem = onCode(hit);
    if (problem) { setWarn(problem); return false; }
    try { navigator.vibrate?.(60); } catch { /* tidak didukung */ }
    setWarn(''); setSt({ k: 'ok', hit }); return true;
  };

  useEffect(() => {
    if (!live) return;
    let dead = false, s: MediaStream | null = null, stopScan: (() => void) | null = null, retry: any = null;
    const fail = (e: any) => {
      if (dead) return;
      stopScan?.(); stopStream(s); s = null;
      const name = e?.name;
      setSt({ k: 'error', msg: name === 'NotReadableError' || name === 'TrackStartError'
        ? 'Kamera sedang dipakai aplikasi atau tab lain. Tutup aplikasi tersebut (mis. Zoom/Teams/tab lain), lalu tekan Coba lagi.'
        : name === 'Ended' ? 'Kamera terputus. Sambungkan kembali kamera lalu tekan Coba lagi.' : camErr(e),
        retry: name !== 'NoApi' });
    };
    const hide = () => { if (document.hidden) { dead = true; stopScan?.(); stopStream(s); s = null; setSt({ k: 'error', msg: 'Pemindaian dijeda karena tab tidak aktif.', retry: true }); } };
    document.addEventListener('visibilitychange', hide);
    (async () => {
      try {
        s = await openStream('environment');
        if (dead) return stopStream(s);
        s.getVideoTracks()[0]?.addEventListener('ended', () => fail({ name: 'Ended' }));
        const v = video.current!; v.srcObject = s; await v.play();
        stopScan = startBarcodeScan(v, hits => {
          if (dead) return;
          if (hits.length > 1) { stopStream(s); s = null; setSt({ k: 'pick', hits }); return; }
          if (accept(hits[0])) { stopStream(s); s = null; return; }
          retry = setTimeout(() => !dead && setRound(r => r + 1), 1800); // kode ditolak → pindai ulang
        }, engine => !dead && setSt({ k: 'scanning', engine }));
      } catch (e) { fail(e); }
    })();
    return () => { dead = true; clearTimeout(retry); document.removeEventListener('visibilitychange', hide); stopScan?.(); stopStream(s); };
  }, [round, live]); // eslint-disable-line react-hooks/exhaustive-deps

  const restart = () => { setWarn(''); setSt({ k: 'starting' }); setRound(r => r + 1); };
  const fromFile = async (inp: HTMLInputElement) => {
    const f = inp.files?.[0]; inp.value = ''; if (!f) return;
    if (!/^image\//.test(f.type)) return setWarn('File harus berupa gambar (JPG, PNG, atau WEBP).');
    setWarn('Membaca gambar…');
    let hits: ScanHit[];
    try { hits = await decodeImageFile(f); } catch { return setWarn('Modul pembaca barcode gagal dimuat atau gambar rusak. Muat ulang halaman lalu coba lagi.'); }
    if (!hits.length) return setWarn('Tidak ada barcode/QR yang dikenali pada gambar. Pastikan kode terlihat utuh, fokus, dan cukup terang.');
    if (hits.length > 1) { setWarn(''); return setSt({ k: 'pick', hits }); }
    accept(hits[0]);
  };

  return <div className="bsc">
    {live ? <div className="cam sc"><video ref={video} playsInline muted aria-label="Pratinjau kamera" /><div className="frm"><i /><i /><i /><i /></div><div className="sl" />
      <div className="cap" role="status">{st.k === 'starting' ? 'Meminta izin & membuka kamera…' : warn ? 'Kode ditolak, memindai ulang…' : 'Arahkan kamera ke barcode atau QR. Terbaca otomatis.'}</div></div> : null}
    {st.k === 'error' ? <div className="bsc-e" role="alert">{ic('camera')}<div><b>Kamera tidak dapat digunakan</b><p>{st.msg}</p>
      {st.retry ? <button type="button" className="btn o sm" onClick={restart}>{ic('refresh')}Coba lagi</button> : null}</div></div> : null}
    {st.k === 'pick' ? <div className="bsc-p"><b>{st.hits.length} kode terdeteksi. Pilih yang akan dipakai:</b>
      {st.hits.map(h => <button type="button" key={h.text} className="bsc-h" onClick={() => accept(h)}><span className="b gray">{formatLabel(h.format)}</span><span className="mono">{h.text.length > 60 ? h.text.slice(0, 60) + '…' : h.text}</span></button>)}
      <button type="button" className="lnk" onClick={restart}>Pindai ulang</button></div> : null}
    {st.k === 'ok' ? <div className="bsc-ok" role="status">{ic('check')}<span>{formatLabel(st.hit.format)} terbaca</span></div> : null}
    {warn ? <div className={warn.endsWith('…') ? 'hint' : 'err'} style={{ marginTop: 8 }} role={warn.endsWith('…') ? 'status' : 'alert'}>{warn}</div> : null}
    {st.k === 'paused' ? <div className="bsc-e">{ic('camera')}<div><b>Kamera dihentikan</b><p>Tekan Aktifkan Kamera untuk memindai lagi.</p></div></div> : null}
    {st.k !== 'ok' ? <div className="acts" style={{ marginTop: 8 }}>
      {live ? <button type="button" className="btn o sm" onClick={() => { setWarn(''); setSt({ k: 'paused' }); }}>{ic('x')}Hentikan Kamera</button>
        : st.k === 'paused' ? <button type="button" className="btn sm" onClick={restart}>{ic('camera')}Aktifkan Kamera</button> : null}
      <label className="btn o sm">{ic('upload')}Baca dari gambar<input type="file" accept="image/*" hidden onChange={e => fromFile(e.target)} /></label>
    </div> : null}
  </div>;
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
      <div className="acts"><button className="btn o btn-back" onClick={o.backFn || closeModal}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6" /></svg>Periksa kembali</button><button className="btn" onClick={o.okFn}>{o.okLabel || 'Konfirmasi & simpan'}</button></div></div></div>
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

/* ---------- bukti penyerahan (scan wajah untuk Rahasia + foto dokumen) ----------
   Pemindaian QR tidak lagi dilakukan di sisi kurir; QR hanya dipakai saat Registrasi. */
export function EvidenceModal({ id }: { id: string }) {
  const { getDoc, ev, setEv, closeModal, openModal, askReview, api, refresh, toast } = useDots();
  const d = getDoc(id);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  // kamera biasa hanya untuk foto dokumen (wajah punya komponen sendiri)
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
  const camOpen = (k: 'foto' | 'wajah') => setEv(x => ({ ...x, cam: k, err: { ...x.err, [k]: '' } }));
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
  const clear = (k: 'foto' | 'wajah') => setEv(x => ({ ...x, [k]: null }));
  const review = () => {
    const err: Record<string, string> = {};
    if (sec && !ev.wajah) err.wajah = 'Scan wajah wajib dilakukan sampai wajah terdeteksi.';
    if (!ev.foto) err.foto = 'Foto dokumen wajib diambil atau diunggah.';
    if (Object.keys(err).length) return setEv(x => ({ ...x, err }));
    setEv(x => ({ ...x, err: {}, cam: null }));
    const im = (s: string) => <img className="ev big" src={s} alt="" />;
    askReview({
      title: 'Periksa kembali bukti', desc: 'Pastikan bukti sudah benar.',
      rows: [['ID Dokumen', <b key="v" className="id">{d.id}</b>], ['Dokumen', d.nama], ['Penerima', d.penerima],
        ...(sec ? [['Scan wajah', im(ev.wajah!)] as [React.ReactNode, React.ReactNode]] : []), ['Foto Dokumen', im(ev.foto!)]],
      okLabel: 'Konfirmasi penyerahan',
      backFn: () => openModal(<EvidenceModal id={id} />),
      okFn: async () => {
        try {
          await api('POST', `/api/docs/${id}/action`, { type: 'deliver', foto: ev.foto, wajah: sec ? ev.wajah : null });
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
      rows: [['ID Dokumen', <b key="v" className="id">{d.id}</b>], ['Penerima', d.penerima], ['Alasan', a], ['Catatan', cc || '-']],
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

/* ---------- pemindai barcode/QR (khusus registrasi) ---------- */
export function ScanModal({ onUse }: { onUse: (r: { qr: string; nama?: string; tipe?: string }) => void }) {
  const { docs, st, closeModal, openDetail } = useDots();
  const [step, setStep] = useState<'start' | 'cam' | 'result'>('start');
  type Res = { kind: 'new' | 'known' | 'invalid'; id: string; qr: string; raw: string; format: string; msg: string; doc?: (typeof docs)[number]; meta: { nama: string; tipe: string } | null };
  const [res, setRes] = useState<Res | null>(null);

  // Hasil pindai SELALU ditampilkan. Kode dicocokkan ke data dokumen: terdaftar → tunjukkan dokumennya;
  // belum terdaftar & format ID valid → boleh dipakai untuk registrasi; selain itu → hanya ditampilkan isinya.
  const got = (hit: ScanHit) => {
    const c = codeFromScan(hit.text), known = docs.find(d => d.id === c || d.qr === c);
    const base = { qr: c, raw: hit.text, format: hit.format, meta: st.stikers[c] || null };
    if (known) setRes({ ...base, kind: 'known', id: known.id, doc: known, msg: 'Kode sudah terdaftar pada dokumen ' + known.id + '.' });
    else {
      const x = resolveId({ metode: 'QR', qr: c }, docs, () => nextDocId(docs.map(d => d.id)));
      setRes(x.err ? { ...base, kind: 'invalid', id: '-', msg: 'Kode belum terdaftar dan bukan format ID dokumen DOTS. ' + x.err }
        : { ...base, kind: 'new', id: x.id!, msg: 'Kode belum terdaftar. Dapat dipakai untuk registrasi dokumen baru.' });
    }
    setTimeout(() => setStep('result'), 450); // beri waktu umpan balik "terbaca" terlihat
    return null;
  };
  const icn = res?.kind === 'new' ? 'okc' : res?.kind === 'known' ? 'okc inf' : 'okc bad';
  return (
    <div className="ov"><div className="mod sm" role="dialog" aria-modal="true" aria-labelledby="scan-t"><div className="mh"><h2 id="scan-t">Pemindai Barcode / QR</h2><button className="x" onClick={closeModal} aria-label="Tutup">{ic('x')}</button></div>
      {step === 'start' && <>
        <p className="hint c" style={{ marginTop: 6 }}>Arahkan kamera ke barcode atau QR pada stiker dokumen.</p><div className="qrc">{ic('qr')}</div>
        <button className="btn" style={{ width: '100%', padding: 12 }} onClick={() => setStep('cam')}>{ic('camera')}Aktifkan Kamera</button>
        <div className="note" style={{ marginTop: 14 }}>{ic('info')}<span>Izinkan akses kamera saat diminta browser. Mendukung barcode 2D (QR, Micro QR, Data Matrix, Aztec, PDF417, MaxiCode) dan 1D (Code 128, Code 39, Code 93, EAN-13, EAN-8, UPC-A, UPC-E, ITF, Codabar, DataBar). Pastikan kode terang, fokus, dan utuh di dalam bingkai.</span></div></>}
      {step === 'cam' && <>
        <BarcodeCamera onCode={got} />
        <div className="acts" style={{ marginTop: 12 }}><button className="btn o" onClick={closeModal}>Tutup</button></div></>}
      {step === 'result' && res && <>
        <div className={icn}>{ic(res.kind === 'new' ? 'check' : res.kind === 'known' ? 'info' : 'alert')}</div>
        <h3 className="c" style={{ fontSize: 18, margin: '0 0 4px' }}>{formatLabel(res.format)} Berhasil Dipindai</h3>
        <p className={`c scan-st ${res.kind}`} role="status">{res.msg}</p>
        <dl className="kv res"><dt>Format</dt><dd>{formatLabel(res.format)}</dd><dt>Isi barcode</dt><dd className="mono" style={{ wordBreak: 'break-all' }}>{res.raw}</dd>
          {res.kind !== 'invalid' ? <><dt>ID Dokumen</dt><dd><b>{res.id}</b></dd></> : null}
          {res.kind === 'known' && res.doc ? <><dt>Nama Dokumen</dt><dd>{res.doc.nama}</dd><dt>Status</dt><dd>{res.doc.status}</dd></> : null}
          {res.kind === 'new' ? <><dt>Nama Dokumen</dt><dd>{res.meta ? res.meta.nama : '-'}</dd><dt>Jenis Dokumen</dt><dd>{res.meta ? res.meta.tipe : '-'}</dd></> : null}</dl>
        {res.kind === 'new' ? <button className="btn" style={{ width: '100%', padding: 12 }} onClick={() => { onUse({ qr: res.qr, nama: res.meta?.nama, tipe: res.meta?.tipe }); closeModal(); }}>Gunakan Data Ini</button> : null}
        {res.kind === 'known' ? <button className="btn" style={{ width: '100%', padding: 12 }} onClick={() => { closeModal(); openDetail(res.id); }}>Lihat Dokumen {res.id}</button> : null}
        <button className="btn o" style={{ width: '100%', marginTop: 8 }} onClick={() => setStep('cam')}>Scan Ulang</button></>}
    </div></div>
  );
}
