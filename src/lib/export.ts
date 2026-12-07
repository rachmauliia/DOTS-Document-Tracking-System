/* Ekspor Riwayat: PDF (ditulis langsung) & Excel .xlsx (zip tanpa kompresi). Tanpa library, bekerja offline. */
import { fmt } from './shared';

export type ExportRow = (string | number)[];
const p2 = (n: number) => String(n).padStart(2, '0');

export function exportRows(E: { t: string; id: string; nama: string; aksi: string; ket: string; oleh: string; peran: string }[]): ExportRow[] {
  return E.map((e, i) => {
    const d = new Date(e.t);
    return [i + 1, p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear(), p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()), e.id, e.nama, e.aksi, e.ket || '', e.oleh, e.peran];
  });
}
export function stamp() { const d = new Date(); return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()); }
export function saveBlob(b: Blob, name: string) {
  const a = document.createElement('a'), u = URL.createObjectURL(b);
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}

/* ---- Excel ---- */
const CRCT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRCT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files: [string, string][], mime: string) {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], cen: Uint8Array[] = []; let off = 0;
  const dt = new Date(), tm = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1), dd = ((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate();
  files.forEach(([n, s]) => {
    const nb = enc.encode(n), db = enc.encode(s), c = crc32(db);
    const l = new DataView(new ArrayBuffer(30)); l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); l.setUint16(10, tm, true); l.setUint16(12, dd, true); l.setUint32(14, c, true); l.setUint32(18, db.length, true); l.setUint32(22, db.length, true); l.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(l.buffer), nb, db);
    const h = new DataView(new ArrayBuffer(46)); h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x0800, true); h.setUint16(12, tm, true); h.setUint16(14, dd, true); h.setUint32(16, c, true); h.setUint32(20, db.length, true); h.setUint32(24, db.length, true); h.setUint16(28, nb.length, true); h.setUint32(42, off, true);
    cen.push(new Uint8Array(h.buffer), nb); off += 30 + nb.length + db.length;
  });
  const cs = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)] as BlobPart[], { type: mime });
}
const xe = (s: any) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function makeXlsx(rows: ExportRow[]) {
  const H = ['No', 'Tanggal', 'Jam', 'ID Dokumen', 'Nama Dokumen', 'Aktivitas', 'Keterangan', 'Dilakukan oleh', 'Peran'], W = [6, 13, 9, 14, 36, 32, 54, 22, 12], L = String.fromCharCode(64 + H.length);
  const cell = (v: any, r: number, c: number, s: number) => typeof v === 'number' ? `<c r="${String.fromCharCode(65 + c)}${r}" s="${s}"><v>${v}</v></c>` : `<c r="${String.fromCharCode(65 + c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
  let sd = `<row r="1" ht="24" customHeight="1">${H.map((h, c) => cell(h, 1, c, 1)).join('')}</row>`;
  rows.forEach((r, i) => { sd += `<row r="${i + 2}">${r.map((v, c) => cell(v, i + 2, c, c === 0 ? 3 : 2)).join('')}</row>`; });
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', RN = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006/relationships', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const sheet = X + `<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${W.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sd}</sheetData><autoFilter ref="A1:${L}${rows.length + 1}"/></worksheet>`;
  const bd = '<border><left style="thin"><color rgb="FFE5E7EB"/></left><right style="thin"><color rgb="FFE5E7EB"/></right><top style="thin"><color rgb="FFE5E7EB"/></top><bottom style="thin"><color rgb="FFE5E7EB"/></bottom><diagonal/></border>';
  const styles = X + `<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF025E43"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${bd}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  return zipStore([
    ['[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', X + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${RN}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', X + `<workbook xmlns="${NS}" xmlns:r="${RN}"><sheets><sheet name="Riwayat" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', X + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${RN}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${RN}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles], ['xl/worksheets/sheet1.xml', sheet]], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

/* ---- PDF (A4 landscape, font Helvetica bawaan PDF) ---- */
export function makePdf(rows: ExportRow[], meta: { nama: string; peran: string; filters: string[] }) {
  const PW = 842, PH = 595, M = 36, F = 8, LH = 10.5, PD = 4, COLS: [string, number][] = [['No', 24], ['Tanggal', 96], ['ID Dokumen', 60], ['Nama Dokumen', 130], ['Aktivitas', 128], ['Keterangan', 178], ['Oleh', 154]];
  const cx = document.createElement('canvas').getContext('2d')!, fnt = (b?: boolean) => (b ? 'bold ' : '') + F + 'px Helvetica, Arial, sans-serif';
  const WIN: Record<string, string> = { '–': '\x96', '—': '\x97', '·': '\xB7', '‘': '\x91', '’': '\x92', '“': '\x93', '”': '\x94', '•': '\x95', '…': '\x85' };
  const wa = (s: any) => String(s ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, c => c === '→' ? '->' : (WIN[c] || '?')).replace(/[\\()]/g, '\\$&');
  const clean = (s: any) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const wrap = (t: any, w: number, b?: boolean) => {
    cx.font = fnt(b); const out: string[] = []; let cur = '';
    clean(t).split(' ').forEach(word => {
      while (cx.measureText(word).width > w) { let k = word.length; while (k > 1 && cx.measureText(word.slice(0, k)).width > w) k--; if (cur) { out.push(cur); cur = ''; } out.push(word.slice(0, k)); word = word.slice(k); }
      const tr = cur ? cur + ' ' + word : word; if (cx.measureText(tr).width <= w) cur = tr; else { if (cur) out.push(cur); cur = word; }
    });
    if (cur || !out.length) out.push(cur); return out;
  };
  const txt = (x: number, yt: number, s: any, sz: number, bold?: boolean, col?: string | null) => `BT /${bold ? 'F2' : 'F1'} ${sz} Tf ${col || '0.059 0.09 0.165'} rg ${x.toFixed(2)} ${(PH - yt).toFixed(2)} Td (${wa(s)}) Tj ET\n`;
  const rect = (x: number, yt: number, w: number, h: number, col: string) => `${col} rg ${x.toFixed(2)} ${(PH - yt - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f\n`;
  const hline = (x1: number, x2: number, yt: number) => `0.898 0.906 0.922 RG 0.5 w ${x1} ${(PH - yt).toFixed(2)} m ${x2} ${(PH - yt).toFixed(2)} l S\n`;
  const TW = COLS.reduce((a, c) => a + c[1], 0), BOT = PH - M - 18;
  const pages: string[] = []; let c = '', y = 0;
  const head = () => { const h = LH + PD * 2; c += rect(M, y, TW, h, '0.008 0.369 0.263'); let x = M; COLS.forEach(k => { c += txt(x + PD, y + PD + F * 0.85, k[0], F, true, '1 1 1'); x += k[1]; }); y += h; };
  const np = () => { if (c) pages.push(c); c = ''; y = M; head(); };
  c += txt(M, M + 14, 'Riwayat Aktivitas Dokumen', 16, true, '0.008 0.369 0.263');
  c += txt(M, M + 30, 'DOTS · Document Tracking System', 9, false, '0.42 0.447 0.502');
  c += txt(M, M + 43, 'Diekspor oleh ' + meta.nama + ' (' + meta.peran + ') pada ' + fmt(Date.now()) + ' · Total ' + rows.length + ' aktivitas', 9, false, '0.42 0.447 0.502');
  c += txt(M, M + 56, 'Filter: ' + (meta.filters.length ? meta.filters.join(' · ') : 'Semua riwayat'), 9, false, '0.42 0.447 0.502');
  y = M + 70; head();
  rows.forEach((r, i) => {
    const cells = [[String(r[0])], [r[1] + ' ' + r[2]], [r[3]], [r[4]], [r[5]], [r[6] || '-'], [r[7] + ' (' + r[8] + ')']].map((v, k) => wrap(v[0], COLS[k][1] - PD * 2, false));
    const h = Math.max(...cells.map(l => l.length)) * LH + PD * 2;
    if (y + h > BOT) np();
    if (i % 2) c += rect(M, y, TW, h, '0.976 0.98 0.984');
    let x = M; cells.forEach((ls, k) => { ls.forEach((ln, j) => { c += txt(x + PD, y + PD + F * 0.85 + j * LH, ln, F, k === 2, k === 2 ? '0.008 0.369 0.263' : null); }); x += COLS[k][1]; });
    y += h; c += hline(M, M + TW, y);
  });
  pages.push(c);
  const N = pages.length, objs: string[] = [], add = (s: string) => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>'); add('');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  add('<< /Title (Riwayat Aktivitas DOTS) /Producer (DOTS) >>');
  const kids: string[] = [];
  pages.forEach((pc, i) => {
    const full = pc + txt(M, PH - M + 4, 'DOTS · Dokumen ini dibuat otomatis oleh sistem', 7.5, false, '0.42 0.447 0.502') + txt(PW - M - 62, PH - M + 4, 'Halaman ' + (i + 1) + ' dari ' + N, 7.5, false, '0.42 0.447 0.502');
    const pid = objs.length + 1, cid = pid + 1; kids.push(pid + ' 0 R');
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cid} 0 R >>`);
    add(`<< /Length ${full.length} >>\nstream\n${full}endstream`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${N} >>`;
  let out = '%PDF-1.4\n'; const off: number[] = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xr = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xr}\n%%EOF`;
  const u = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) u[i] = out.charCodeAt(i) & 255;
  return new Blob([u], { type: 'application/pdf' });
}
