'use client';
import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ic } from '../../lib/icons';
import { useDots } from '../ctx';
import { DocsView, Empty, PageHeader, ViewToggle, useDropFit } from '../ui';
import { ScanModal } from '../modals';
import { canDo, nextDocId, resolveId } from '../../lib/shared';
import { DeptPicker } from './MasterPage';

interface Reg { tipe: string; metode: string; qr: string; nama: string; jenisId: string; pt: string; pengirim: string; penerima: string; dept: string; catatan: string }
const blankReg = (): Reg => ({ tipe: 'Umum', metode: 'Manual', qr: '', nama: '', jenisId: '', pt: 'Internal', pengirim: '', penerima: '', dept: '', catatan: '' });

/* kolom pencarian karyawan (combobox): data karyawan & departemen dari database, posisi daftar menyesuaikan layar */
function EmpCombo({ id, value, placeholder, onType, onPick, dept }: { id: string; value: string; placeholder: string; onType: () => void; onPick: (n: string, dept: string) => void; dept?: string }) {
  const { st } = useDots();
  const [text, setText] = useState(value), [open, setOpen] = useState(false), [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null), fit = useDropFit(box, open), lb = id + '-list';
  useEffect(() => {
    const md = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', md); return () => document.removeEventListener('pointerdown', md);
  }, []);
  const q = text.toLowerCase(), L = st.employees.filter(e => (!dept || e.dept === dept) && (!q || e.nama.toLowerCase().includes(q) || e.dept.toLowerCase().includes(q)));
  const pick = (e: { nama: string; dept: string }) => { setText(e.nama); setOpen(false); onPick(e.nama, e.dept); };
  useEffect(() => { if (open) box.current?.querySelector('li.hi')?.scrollIntoView({ block: 'nearest' }); }, [hi, open]);
  return (
    <div className="cb" ref={box}>
      <input id={id} value={text} placeholder={placeholder} autoComplete="off" role="combobox" aria-expanded={open} aria-controls={lb} aria-autocomplete="list"
        aria-activedescendant={open && L[hi] ? lb + '-' + hi : undefined} onFocus={() => { setOpen(true); setHi(0); }}
        onChange={e => { setText(e.target.value); onType(); setOpen(true); setHi(0); }}
        onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi(h => Math.min(h + 1, L.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); } else if (e.key === 'Enter' && open && L[hi]) { e.preventDefault(); pick(L[hi]); } else if (e.key === 'Escape' || e.key === 'Tab') setOpen(false); }} />
      {ic('search')}
      {open && <ul {...fit} id={lb} role="listbox">
        {L.length ? L.map((e, i) => <li key={e.nama} id={lb + '-' + i} role="option" aria-selected={e.nama === value} className={i === hi ? 'hi' : ''} onMouseDown={x => { x.preventDefault(); pick(e); }}>{e.nama}<small>{e.dept}</small></li>) : <li className="none">Karyawan tidak ditemukan</li>}
      </ul>}
    </div>
  );
}

export default function RegistrationPage() {
  const { me, docs, st, recent, setRecent, openModal, askReview, closeModal, api, refresh, toast, getDoc } = useDots();
  const router = useRouter(), sp = useSearchParams();
  const [rf, setRf] = useState(false), [redit, setRedit] = useState<string | null>(null);
  const [reg, setReg] = useState<Reg>(blankReg()), [errs, setErrs] = useState<Record<string, string>>({}), [pg, setPg] = useState(1);
  const findEmp = (v: string) => st.employees.find(e => e.nama.toLowerCase() === String(v).trim().toLowerCase());

  const regNew = () => { setRf(true); setRedit(null); setReg(blankReg()); setErrs({}); };
  const regCancel = () => { setRf(false); setRedit(null); setReg(blankReg()); setErrs({}); };
  const regEdit = (id: string) => {
    const d = getDoc(id);
    if (!d || !canDo('manage', d, me)) return toast('Hanya dokumen yang belum diserahkan ke kurir yang bisa diubah.', 'err');
    setRf(true); setRedit(id); setErrs({});
    setReg({ tipe: d.tipe || 'Umum', metode: d.metode, qr: d.qr, nama: d.nama, jenisId: d.jenisId || '', pt: findEmp(d.pengirim) ? 'Internal' : 'Eksternal', pengirim: d.pengirim, penerima: d.penerima, dept: d.deptTujuan, catatan: d.catatan || '' });
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    if (sp.get('new')) { regNew(); router.replace('/registration'); }
    const ed = sp.get('edit'); if (ed) { regEdit(ed); router.replace('/registration'); }
  }, [sp]); // eslint-disable-line react-hooks/exhaustive-deps

  const scanOpen = () => openModal(<ScanModal onUse={r => {
    setReg(x => ({ ...x, qr: r.qr, ...(r.nama ? { nama: r.nama, tipe: r.tipe || x.tipe } : {}) })); setErrs({}); toast('Kode barcode/QR digunakan.');
  }} />);
  const set = (k: keyof Reg, v: string) => {
    setReg(r => ({ ...r, [k]: v, ...(k === 'metode' && v === 'Manual' ? { qr: '' } : {}) }));
    if (k === 'metode') { setErrs({}); if (v === 'QR' && !reg.qr) scanOpen(); }
  };
  const clearErr = (k: string) => setErrs(e => { const n = { ...e }; delete n[k]; return n; });

  const check = () => {
    const r = { ...reg }, e: Record<string, string> = {};
    if (!redit && r.metode === 'QR') { const x = resolveId(r, docs, () => nextDocId(docs.map(d => d.id))); if (x.err) e.id = x.err; }
    if (!r.nama.trim()) e.nama = 'Nama dokumen wajib diisi.';
    if (!r.jenisId) e.jenisId = 'Pilih jenis dokumen.';
    if (r.pt === 'Internal') { if (!findEmp(r.pengirim)) e.pengirim = 'Pilih pengirim dari daftar karyawan.'; } else if (!r.pengirim.trim()) e.pengirim = 'Nama pengirim wajib diisi.';
    const em = findEmp(r.penerima); if (!em) e.penerima = 'Pilih penerima dari daftar karyawan.'; else { r.penerima = em.nama; r.dept = em.dept; }
    setErrs(e); if (Object.keys(e).length) return;
    setReg(r);
    const j = st.jenis.find(x => x.id === r.jenisId)!;
    askReview({
      title: redit ? 'Periksa Perubahan' : 'Periksa Data Dokumen', desc: 'Dokumen akan berstatus Dokumen Didaftarkan dan menunggu dikirim melalui Handover.',
      rows: [['Nama', r.nama], ['Jenis', j.nama], ['Kerahasiaan', r.tipe || 'Umum'], ['Pengirim', r.pengirim], ['Penerima', r.penerima + ' (' + r.dept + ')'], ['Catatan', r.catatan || '-']], okLabel: 'Simpan',
      okFn: async () => {
        const body = { nama: r.nama, jenisId: r.jenisId, tipe: r.tipe, pengirim: r.pengirim, penerima: r.penerima, catatan: r.catatan, metode: r.metode, qr: r.qr };
        try {
          if (redit) { await api('PATCH', '/api/docs/' + redit, body); closeModal(); regCancel(); await refresh(); toast('Data ' + redit + ' diperbarui.'); }
          else { const { id } = await api('POST', '/api/docs', body); setRecent(x => [id, ...x]); closeModal(); regCancel(); await refresh(); toast('Dokumen ' + id + ' berhasil didaftarkan.'); }
        } catch (er: any) { closeModal(); if (/QR/.test(er.message)) setErrs({ id: er.message }); toast(er.message, 'err'); }
      },
    });
  };

  const F = ({ k, l, children, c, rq }: { k: string; l: string; children: ReactNode; c?: string; rq?: boolean }) => (
    <div className={`f ${errs[k] ? 'bad' : ''} ${c || ''}`}><label>{l}{rq && <> <span className="req">*</span></>}</label>{children}{errs[k] && <div className="err">{errs[k]}</div>}</div>
  );

  const recentDocs = recent.map(getDoc).filter(d => d && d.stage === 'reg' && d.status === 'Dokumen Didaftarkan') as NonNullable<ReturnType<typeof getDoc>>[];
  const ed = redit;
  return (
    <>
      <PageHeader page="registration" actions={<button className="btn" onClick={regNew}>{ic('plus')}Tambah Dokumen</button>} />
      {rf && (
        <div className="card" key={ed || 'new'}>
          <div className="mh"><h3>{ic('registration')}{ed ? 'Ubah Dokumen ' + ed : 'Registrasi Dokumen Baru'}</h3><button className="x" onClick={regCancel} aria-label="Tutup">{ic('x')}</button></div>
          <div className="form">
            {!ed && (
              <div className="full"><span className="lb">Metode ID</span>
                <div className="rad meth">
                  <label><input type="radio" name="m" checked={reg.metode === 'Manual'} onChange={() => set('metode', 'Manual')} /><span><b>ID Otomatis</b><small>ID dibuat sistem saat disimpan.</small></span></label>
                  <label><input type="radio" name="m" checked={reg.metode === 'QR'} onChange={() => set('metode', 'QR')} /><span><b>Scan Barcode / QR</b><small>Pindai stiker atau barcode pada dokumen.</small></span></label>
                </div>
                {reg.metode === 'QR' && <div className={`note ${errs.id ? 'r' : ''}`} style={{ marginTop: 10 }}>{ic('qr')}<span style={{ flex: 1 }}>{reg.qr ? <>Kode terbaca: <b>{reg.qr}</b></> : (errs.id || 'Barcode/QR belum dipindai.')}</span>
                  <button className="lnk" onClick={scanOpen}>{reg.qr ? 'Pindai ulang' : 'Buka Pemindai'}</button></div>}
              </div>
            )}
            <F k="nama" l="Nama Dokumen" c="full" rq><input value={reg.nama} placeholder="Contoh: Kontrak Kerja Sama" onChange={e => set('nama', e.target.value)} /></F>
            <F k="jenisId" l="Jenis Dokumen" rq>
              <select value={reg.jenisId} onChange={e => set('jenisId', e.target.value)}><option value="">Pilih jenis dokumen</option>{st.jenis.map(j => <option key={j.id} value={j.id}>{j.nama} ({j.id})</option>)}</select>
            </F>
            <F k="tipe" l="Kerahasiaan Dokumen" c="full" rq>
              <div className="docopt" role="radiogroup">
                <label className="umum"><span className="oi">{ic('globe')}</span><span className="ot"><b>Umum</b><small>Boleh dilihat semua pihak yang terlibat dalam pengiriman.</small></span><input type="radio" name="tp" checked={reg.tipe !== 'Rahasia'} onChange={() => set('tipe', 'Umum')} /></label>
                <label className="rahasia"><span className="oi">{ic('lock')}</span><span className="ot"><b>Rahasia</b><small>Isi terbatas, hanya diserahkan langsung ke penerima.</small></span><input type="radio" name="tp" checked={reg.tipe === 'Rahasia'} onChange={() => set('tipe', 'Rahasia')} /></label>
              </div>
            </F>
            <F k="pengirim" l="Nama Pengirim" c="pg" rq>
              <div className="pgseg" role="radiogroup">
                <label><input type="radio" name="pt" checked={reg.pt !== 'Eksternal'} onChange={() => { setReg(r => ({ ...r, pt: 'Internal', pengirim: '' })); clearErr('pengirim'); }} />Internal</label>
                <label><input type="radio" name="pt" checked={reg.pt === 'Eksternal'} onChange={() => { setReg(r => ({ ...r, pt: 'Eksternal', pengirim: '' })); clearErr('pengirim'); }} />Eksternal</label>
              </div>
              {reg.pt === 'Eksternal'
                ? <input value={reg.pengirim} placeholder="Ketik nama pengirim / instansi" onChange={e => set('pengirim', e.target.value)} />
                : <EmpCombo key={'pg' + reg.pt} id="pgr" value={reg.pengirim} placeholder="Cari nama karyawan" onType={() => set('pengirim', '')} onPick={n => { set('pengirim', n); clearErr('pengirim'); }} />}
            </F>
            <F k="penerima" l="Nama Penerima" rq>
              <EmpCombo key={'pnr' + reg.dept} id="pnr" value={reg.penerima} dept={reg.dept || undefined} placeholder={reg.dept ? 'Cari karyawan di departemen ini' : 'Cari nama karyawan'} onType={() => setReg(r => ({ ...r, penerima: '' }))}
                onPick={(n, d) => { setReg(r => ({ ...r, penerima: n, dept: d })); clearErr('penerima'); clearErr('dept'); }} />
            </F>
            <F k="dept" l="Departemen Tujuan" c="full" rq>
              <DeptPicker id="dpt" opts={st.depts} value={st.depts.find(d => d.label === reg.dept)?.id || ''}
                onPick={idd => { const lb = st.depts.find(d => d.id === idd)?.label || ''; setReg(r => ({ ...r, dept: lb, penerima: findEmp(r.penerima)?.dept === lb ? r.penerima : '' })); clearErr('dept'); }} />
              <div className="hint2">Pilih departemen untuk menyaring daftar penerima, atau pilih penerima langsung (departemen terisi otomatis).</div>
            </F>
            <F k="catatan" l="Catatan" c="full"><textarea rows={2} value={reg.catatan} onChange={e => set('catatan', e.target.value)} /></F>
          </div>
          <div className="fbar"><button className="btn o" onClick={regCancel}>Batal</button><button className="btn" onClick={check}>Simpan{ic('arrow')}</button></div>
        </div>
      )}
      <div className="sech"><div><h3>{ic('doc')}Pratinjau Hasil Registrasi</h3></div><ViewToggle onChange={() => setPg(1)} /></div>
      <div id="list">
        {recentDocs.length
          ? <DocsView D={recentDocs} crud pg={pg} setPg={setPg} />
          : <Empty t="Belum ada dokumen yang baru didaftarkan" i="doc" s={<span className="hint">Pratinjau hanya menampilkan dokumen berstatus Dokumen Didaftarkan. Dokumen yang sudah diproses di Handover tidak lagi ditampilkan di sini.</span>} />}
      </div>
    </>
  );
}
