'use client';
import React, { Fragment, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ic } from '../lib/icons';
import { useDots, type ReviewOpts } from './ctx';
import { Badge, Conf, Steps } from './ui';
import { ACT, ALASAN, canDo, fmt, isSec, nextDocId, resolveId } from '../lib/shared';

/* ---------- kamera ---------- */
export const camErr = (e: any) => ({
  NotAllowedError: 'Izin kamera ditolak. Aktifkan izin kamera pada browser, lalu coba lagi.',
  NotFoundError: 'Kamera tidak ditemukan pada perangkat ini.',
  NotReadableError: 'Kamera sedang dipakai aplikasi lain.',
  NoApi: 'Browser tidak mendukung kamera (butuh HTTPS atau localhost).',
} as Record<string, string>)[e && e.name] || 'Kamera tidak dapat dibuka.';
function shrink(src: CanvasImageSource, w: number, h: number) {
  const s = Math.min(1, 480 / w), c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .65);
}
async function openStream(facing: string) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw { name: 'NoApi' };
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } });
}
const stopStream = (s: MediaStream | null) => s?.getTracks().forEach(t => t.stop());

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

/* ---------- bukti penyerahan (foto dokumen + scan wajah untuk Rahasia) ---------- */
export function EvidenceModal({ id }: { id: string }) {
  const { getDoc, ev, setEv, closeModal, openDetail, openModal, askReview, api, refresh, toast } = useDots();
  const d = getDoc(id);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!ev.cam) return;
    const k = ev.cam; let dead = false;
    (async () => {
      try {
        const s = await openStream(k === 'wajah' ? 'user' : 'environment');
        if (dead) return stopStream(s);
        stream.current = s;
        if (video.current) { video.current.srcObject = s; await video.current.play(); }
      } catch (e) {
        setEv(x => ({ ...x, cam: null, err: { ...x.err, [k]: camErr(e) + (k === 'foto' ? ' Gunakan Unggah Foto.' : ' Status tetap Menunggu.') } }));
      }
    })();
    return () => { dead = true; stopStream(stream.current); stream.current = null; };
  }, [ev.cam]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return null;
  const sec = isSec(d);
  const camOpen = (k: 'foto' | 'wajah') => setEv(x => ({ ...x, cam: k, err: { ...x.err, [k]: '' } }));
  const shot = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return toast('Kamera belum siap.', 'err');
    const k = ev.cam!; const img = shrink(v, v.videoWidth, v.videoHeight);
    setEv(x => ({ ...x, [k]: img, cam: null, err: { ...x.err, [k]: '' } }));
  };
  const fileGet = (inp: HTMLInputElement) => {
    const f = inp.files?.[0]; if (!f) return;
    const bad = (m: string) => setEv(x => ({ ...x, err: { ...x.err, foto: m } }));
    if (!/^image\//.test(f.type)) return bad('File harus berupa gambar (JPG atau PNG).');
    if (f.size > 8e6) return bad('Ukuran file maksimal 8 MB.');
    const img = new Image(), u = URL.createObjectURL(f);
    img.onload = () => { const s = shrink(img, img.width, img.height); URL.revokeObjectURL(u); setEv(x => ({ ...x, foto: s, err: { ...x.err, foto: '' } })); };
    img.onerror = () => bad('Gambar tidak dapat dibaca.');
    img.src = u;
  };
  const clear = (k: 'foto' | 'wajah') => setEv(x => ({ ...x, [k]: null }));
  const review = () => {
    const err: Record<string, string> = {};
    if (sec && !ev.wajah) err.wajah = 'Verifikasi wajah wajib dilakukan.';
    if (!ev.foto) err.foto = 'Foto dokumen wajib diambil atau diunggah.';
    if (Object.keys(err).length) return setEv(x => ({ ...x, err }));
    setEv(x => ({ ...x, err: {} }));
    const im = (s: string) => <img className="ev big" src={s} alt="" />;
    askReview({
      title: 'Periksa kembali bukti', desc: 'Pastikan bukti sudah benar.',
      rows: [['ID Dokumen', <b className="id">{d.id}</b>], ['Dokumen', d.nama], ['Penerima', d.penerima], ...(sec ? [['Scan wajah', im(ev.wajah!)] as [React.ReactNode, React.ReactNode]] : []), ['Foto Dokumen', im(ev.foto!)]],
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
  const blk = (k: 'foto' | 'wajah', t: string, note: string) => (
    <div className={`ebk ${ev.err[k] ? 'bad' : ''}`}><b>{t}</b><p className="hint">{note}</p>
      {ev.cam === k ? <>
        <div className="cam" style={{ marginTop: 8 }}><video ref={video} playsInline muted /></div>
        <div className="acts" style={{ marginTop: 8 }}><button className="btn sm" onClick={shot}>{ic('camera')}Ambil Foto</button>
          <button className="btn o sm" onClick={() => setEv(x => ({ ...x, cam: null }))}>Batal</button></div></>
        : ev[k] ? <>
          <img className="ev big" src={ev[k]!} alt={t} />
          <div className="acts" style={{ marginTop: 8 }}><button className="btn o sm" onClick={() => clear(k)}>Ulangi</button></div></>
          : <div className="acts" style={{ marginTop: 8 }}>
            <button className="btn o sm" onClick={() => camOpen(k)}>{ic('camera')}Buka Kamera</button>
            {k === 'foto' && <label className="btn o sm">{ic('upload')}Unggah Foto<input type="file" accept="image/*" hidden onChange={e => fileGet(e.target)} /></label>}</div>}
      {ev.err[k] && <div className="err">{ev.err[k]}</div>}
    </div>
  );
  return (
    <div className="ov"><div className="mod">
      <div className="mh"><div><h2>Bukti Penyerahan</h2><p className="hint">{d.id} · {d.nama} → {d.penerima}</p><div style={{ marginTop: 4 }}><Conf tipe={d.tipe} /></div></div>
        <button className="x" onClick={closeModal} aria-label="Tutup">{ic('x')}</button></div>
      <div className={`note ${sec ? 'r' : ''}`}>{ic(sec ? 'lock' : 'info')}<span>{sec ? 'Rahasia: wajib scan wajah & foto dokumen.' : 'Umum: cukup foto dokumen.'}</span></div>
      {sec && blk('wajah', '1. Scan Wajah Penerima', 'Pakai kamera depan. Foto wajah otomatis tersimpan sebagai bukti.')}
      {blk('foto', (sec ? '2. ' : '') + 'Foto Dokumen', 'Ambil foto atau unggah file.')}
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
      rows: [['ID Dokumen', <b className="id">{d.id}</b>], ['Penerima', d.penerima], ['Alasan', a], ['Catatan', cc || '-']],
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

/* ---------- pemindai QR ---------- */
export function ScanModal({ onUse }: { onUse: (r: { qr: string; nama?: string; tipe?: string }) => void }) {
  const { docs, st, closeModal } = useDots();
  const [step, setStep] = useState<'start' | 'cam' | 'result'>('start');
  const [res, setRes] = useState<{ id: string; qr: string; ext: boolean; meta: { nama: string; tipe: string } | null } | null>(null);
  const [err, setErr] = useState(''), [cap, setCap] = useState('Arahkan kamera ke QR Code pada stiker dokumen.');
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (step !== 'cam') return;
    let dead = false, s: MediaStream | null = null, timer: any = null;
    (async () => {
      try {
        s = await openStream('environment');
        if (dead) return stopStream(s);
        const v = video.current!; v.srcObject = s; await v.play();
        const BD = (window as any).BarcodeDetector;
        if (BD) {
          const det = new BD({ formats: ['qr_code'] });
          timer = setInterval(async () => { try { const r = await det.detect(v); if (r.length) got(r[0].rawValue); } catch { /* abaikan */ } }, 400);
        } else setCap('Browser ini belum bisa membaca QR otomatis. Coba browser lain (Chrome/Edge).');
      } catch (e) { stopStream(s); setErr(camErr(e)); }
    })();
    return () => { dead = true; clearInterval(timer); stopStream(s); };
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const got = (code: string) => {
    const c = String(code).trim().toUpperCase(), x = resolveId({ metode: 'QR', qr: c }, docs, () => nextDocId(docs.map(d => d.id)));
    if (x.err) return setErr(x.err);
    setRes({ id: x.id!, qr: c, ext: c !== x.id, meta: st.stikers[c] || null }); setStep('result');
  };
  const startCam = () => { setErr(''); setStep('cam'); };
  return (
    <div className="ov"><div className="mod sm"><div className="mh"><h2>Pemindai QR Code</h2><button className="x" onClick={closeModal} aria-label="Tutup">{ic('x')}</button></div>
      {step === 'start' && <>
        <p className="hint c" style={{ marginTop: 6 }}>Arahkan kamera ke stiker dokumen.</p><div className="qrc">{ic('qr')}</div>
        <button className="btn" style={{ width: '100%', padding: 12 }} onClick={startCam}>{ic('camera')}Buka Kamera</button>
        <div className="note" style={{ marginTop: 14 }}>{ic('info')}<span>Izinkan akses kamera di browser.</span></div><div className="err">{err}</div></>}
      {step === 'cam' && <>
        <div className="cam sc"><video ref={video} playsInline muted /><div className="frm"><i /><i /><i /><i /></div><div className="sl" /><div className="cap">{cap}</div></div>
        <div className="err" style={{ marginTop: 8 }}>{err}</div>
        <div className="acts" style={{ marginTop: 12 }}><button className="btn o" onClick={closeModal}>Tutup</button></div></>}
      {step === 'result' && res && <>
        <div className="okc">{ic('check')}</div><h3 className="c" style={{ fontSize: 18, margin: '0 0 4px' }}>QR Code Berhasil Dipindai</h3>
        <p className="hint c">{res.meta ? 'Data ditemukan. Lanjut isi form.' : 'ID terbaca. Lanjut isi form.'}</p>
        <dl className="kv res"><dt>ID Dokumen</dt><dd><b>{res.id}</b></dd>{res.ext && <><dt>Kode QR</dt><dd>{res.qr}</dd></>}
          <dt>Nama Dokumen</dt><dd>{res.meta ? res.meta.nama : '-'}</dd><dt>Jenis Dokumen</dt><dd>{res.meta ? res.meta.tipe : '-'}</dd>
          <dt>Tanggal Registrasi</dt><dd>{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</dd></dl>
        <button className="btn" style={{ width: '100%', padding: 12 }} onClick={() => { onUse({ qr: res.qr, nama: res.meta?.nama, tipe: res.meta?.tipe }); closeModal(); }}>Gunakan Data Ini</button>
        <button className="btn o" style={{ width: '100%', marginTop: 8 }} onClick={startCam}>Scan Ulang</button></>}
    </div></div>
  );
}
