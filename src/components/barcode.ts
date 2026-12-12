'use client';
/*
 * Pemindai barcode multi-format untuk Registrasi.
 *
 * Mesin yang dipakai (berurutan):
 *  1. BarcodeDetector bawaan browser (Chrome Android/macOS/ChromeOS) dengan SEMUA format yang didukung perangkat.
 *  2. zxing-cpp (paket zxing-wasm, WebAssembly yang di-host sendiri di /zxing) – mesin utama di Chrome Windows,
 *     Firefox, dan Safari. Membaca SEMUA format yang didukung zxing-cpp (QR, Micro QR, rMQR, Data Matrix, Aztec,
 *     PDF417, MaxiCode, Code 128, Code 39, Code 93, EAN-13/8, UPC-A/E, ITF, Codabar, DataBar, dst.), termasuk
 *     beberapa kode sekaligus dan kode yang diputar.
 *  3. Cadangan bila WebAssembly gagal dimuat: ZXing-js (@zxing/library) + jsQR.
 *
 * Barcode 1D diputar 90° bila tidak terbaca (stiker sering difoto miring). Untuk gambar statis, frame juga
 * dipotong per bagian agar beberapa kode dalam satu foto (mis. dua stiker) dapat terbaca semuanya.
 */

export interface ScanHit { text: string; format: string }

const NATIVE_FORMATS = ['qr_code', 'data_matrix', 'aztec', 'pdf417', 'code_128', 'code_39', 'code_93', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'codabar'];
const LABEL: Record<string, string> = {
  qr_code: 'QR Code', data_matrix: 'Data Matrix', aztec: 'Aztec', pdf417: 'PDF417', code_128: 'Code 128', code_39: 'Code 39', code_93: 'Code 93',
  ean_13: 'EAN-13', ean_8: 'EAN-8', upc_a: 'UPC-A', upc_e: 'UPC-E', itf: 'ITF', codabar: 'Codabar',
  QR_CODE: 'QR Code', DATA_MATRIX: 'Data Matrix', AZTEC: 'Aztec', PDF_417: 'PDF417', CODE_128: 'Code 128', CODE_39: 'Code 39', CODE_93: 'Code 93',
  EAN_13: 'EAN-13', EAN_8: 'EAN-8', UPC_A: 'UPC-A', UPC_E: 'UPC-E', ITF: 'ITF', CODABAR: 'Codabar',
};
const CPP_LABEL: Record<string, string> = {
  QRCode: 'QR Code', MicroQRCode: 'Micro QR', RMQRCode: 'rMQR', DataMatrix: 'Data Matrix', PDF417: 'PDF417', MicroPDF417: 'MicroPDF417',
  CompactPDF417: 'Compact PDF417', MaxiCode: 'MaxiCode', Code128: 'Code 128', Code39: 'Code 39', Code39Std: 'Code 39', Code39Ext: 'Code 39 Extended',
  Code93: 'Code 93', EAN13: 'EAN-13', EAN8: 'EAN-8', UPCA: 'UPC-A', UPCE: 'UPC-E', ITF14: 'ITF-14', DataBar: 'DataBar', DataBarExp: 'DataBar Expanded',
  DataBarLtd: 'DataBar Limited', AztecCode: 'Aztec', AztecRune: 'Aztec Rune', DXFilmEdge: 'DX Film Edge', ISBN: 'ISBN', Telepen: 'Telepen',
};
export const formatLabel = (f: string) => LABEL[f] || CPP_LABEL[f] || f;

/* ---------- zxing-cpp (WebAssembly) ---------- */
/** zxing-cpp melaporkan UPC-A sebagai EAN-13 berawalan 0 dan UPC-E dalam bentuk 13 digit.
 *  Disamakan dengan BarcodeDetector/label kemasan: UPC-A 12 digit, UPC-E 8 digit. */
function normUpc(h: ScanHit): ScanHit {
  if (h.format === 'EAN13' && /^0\d{12}$/.test(h.text)) return { text: h.text.slice(1), format: 'UPCA' };
  if (h.format === 'UPCE' && /^0[01]\d{11}$/.test(h.text)) return { text: upcACompress(h.text.slice(1)) || h.text.slice(1), format: 'UPCE' };
  return h;
}
/** UPC-A (12 digit) → UPC-E (8 digit) bila bisa dikompres; null bila tidak. */
function upcACompress(a: string): string | null {
  const ns = a[0], m = a.slice(1, 6), p = a.slice(6, 11), ck = a[11];
  if (!/^[01]$/.test(ns)) return null;
  if (/^\d\d[012]00$/.test(m) && /^00\d{3}$/.test(p)) return ns + m.slice(0, 2) + p.slice(2) + m[2] + ck;
  if (/^\d{3}00$/.test(m) && /^000\d\d$/.test(p)) return ns + m.slice(0, 3) + p.slice(3) + '3' + ck;
  if (/^\d{4}0$/.test(m) && /^0000\d$/.test(p)) return ns + m.slice(0, 4) + p[4] + '4' + ck;
  if (/^0000[5-9]$/.test(p) && m[4] !== '0') return ns + m + p[4] + ck;
  return null;
}
type Cpp = (d: ImageData, max: number) => Promise<ScanHit[]>;
let cppP: Promise<Cpp> | null = null;
export function loadCpp(): Promise<Cpp> {
  if (!cppP) {
    cppP = import('zxing-wasm/reader').then(async Z => {
      // File .wasm di-host sendiri (disalin oleh scripts/copy-mediapipe.mjs) — tanpa CDN pihak ketiga.
      await Z.prepareZXingModule({ overrides: { locateFile: (p: string, pre: string) => (p.endsWith('.wasm') ? '/zxing/zxing_reader.wasm' : pre + p) }, fireImmediately: true });
      return async (d: ImageData, max: number) => {
        const r = await Z.readBarcodes(d, { formats: [], tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: max });
        return uniq(r.filter(x => x.isValid && x.text).map(x => normUpc({ text: x.text, format: String(x.format) })));
      };
    }).catch(e => { cppP = null; throw e; });
  }
  return cppP;
}

/* ---------- ZXing (dimuat sekali, hanya saat dibutuhkan) ----------
   Reader dipanggil satu per satu (bukan MultiFormatReader) karena MultiFormatReader mencetak console.warn
   untuk setiap frame yang tidak berisi kode. */
type Zx = { decode: (lum: Uint8ClampedArray, w: number, h: number) => ScanHit | null };
let zxP: Promise<Zx> | null = null;
function loadZxing(): Promise<Zx> {
  if (!zxP) {
    zxP = import('@zxing/library').then(Z => {
      const F = Z.BarcodeFormat;
      const hints = new Map<any, any>([
        // CODE_93 & UPC_E sengaja tidak dimasukkan: reader ZXing-js 0.23 untuk keduanya gagal pada gambar valid dan
        // melempar galat yang menghentikan reader 1D lain di frame yang sama. Keduanya tetap dibaca lewat BarcodeDetector bawaan.
        [Z.DecodeHintType.POSSIBLE_FORMATS, [F.CODE_128, F.CODE_39, F.EAN_13, F.EAN_8, F.UPC_A, F.ITF, F.CODABAR]],
        [Z.DecodeHintType.TRY_HARDER, true],
      ]);
      const readers: any[] = [new Z.MultiFormatOneDReader(hints), new Z.QRCodeReader(), new Z.DataMatrixReader(), new Z.AztecCodeReader(), new Z.PDF417Reader()];
      return {
        decode(lum, w, h) {
          const src = new Z.RGBLuminanceSource(lum, w, h);
          for (const bin of [new Z.HybridBinarizer(src), new Z.GlobalHistogramBinarizer(src)]) {
            const bmp = new Z.BinaryBitmap(bin);
            for (const r of readers) {
              try {
                const res = r.decode(bmp, hints);
                const text = res?.getText();
                if (text) return { text, format: F[res.getBarcodeFormat()] as unknown as string };
              } catch { /* format ini tidak ditemukan */ } finally { r.reset?.(); }
            }
          }
          return null;
        },
      };
    }).catch(e => { zxP = null; throw e; });
  }
  return zxP;
}

let jsqrP: Promise<any> | null = null;
const loadJsQR = () => (jsqrP ||= import('jsqr').then(m => m.default).catch(e => { jsqrP = null; throw e; }));

/* ---------- utilitas gambar ---------- */
function gray(d: ImageData) {
  const p = d.data, out = new Uint8ClampedArray(d.width * d.height);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (p[i] * 77 + p[i + 1] * 150 + p[i + 2] * 29) >> 8;
  return out;
}
function rot90(lum: Uint8ClampedArray, w: number, h: number) {
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + (h - 1 - y)] = lum[y * w + x];
  return out; // lebar baru = h, tinggi baru = w
}

/** Satu percobaan baca pada ImageData. rotate=true juga mencoba versi 90° (untuk barcode 1D). */
async function decodeImageData(d: ImageData, rotate: boolean): Promise<ScanHit | null> {
  const cpp = await loadCpp().catch(() => null);
  if (cpp) return (await cpp(d, 1))[0] || null;
  const zx = await loadZxing();
  const lum = gray(d);
  let hit = zx.decode(lum, d.width, d.height);
  if (!hit && rotate) hit = zx.decode(rot90(lum, d.width, d.height), d.height, d.width);
  if (!hit) {
    const jsQR = await loadJsQR();
    const q = jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' });
    if (q?.data) hit = { text: q.data, format: 'QR_CODE' };
  }
  return hit;
}

let nativeP: Promise<any | null> | null = null;
function loadNative() {
  if (!nativeP) {
    nativeP = (async () => {
      const BD = (globalThis as any).BarcodeDetector;
      if (!BD) return null;
      try {
        const sup: string[] = (await BD.getSupportedFormats?.()) || [];
        const formats = NATIVE_FORMATS.filter(f => sup.includes(f));
        return formats.length ? new BD({ formats }) : null;
      } catch { return null; }
    })();
  }
  return nativeP;
}

const uniq = (a: ScanHit[]) => a.filter((h, i) => h.text && a.findIndex(x => x.text === h.text) === i);

/**
 * Memindai terus-menerus dari <video>. onHits dipanggil sekali dengan semua kode berbeda yang terbaca
 * pada frame tersebut, lalu pemindaian berhenti. Mengembalikan fungsi stop.
 */
export function startBarcodeScan(video: HTMLVideoElement, onHits: (hits: ScanHit[]) => void, onEngine?: (name: string) => void) {
  let stop = false, raf = 0, last = 0, busy = false, n = 0;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  (async () => {
    const native = await loadNative();
    const cpp = native ? null : await loadCpp().catch(() => null);
    if (!native && !cpp) await loadZxing().catch(() => null);
    if (stop) return;
    onEngine?.(native ? 'BarcodeDetector' : cpp ? 'zxing-cpp' : 'ZXing');
    const tick = async (t: number) => {
      if (stop) return;
      if (!busy && t - last > (native ? 120 : cpp ? 150 : 220) && video.readyState >= 2 && video.videoWidth) {
        last = t; busy = true;
        try {
          let hits: ScanHit[] = [];
          if (native) {
            const r = await native.detect(video);
            hits = uniq(r.map((x: any) => ({ text: String(x.rawValue || ''), format: x.format })));
          } else if (cpp) {
            // zxing-cpp membaca beberapa kode sekaligus (maks. 8) dan mencoba rotasi/inversi sendiri.
            const vw = video.videoWidth, vh = video.videoHeight, s = Math.min(1, 1280 / Math.max(vw, vh));
            canvas.width = Math.round(vw * s); canvas.height = Math.round(vh * s);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            hits = await cpp(ctx.getImageData(0, 0, canvas.width, canvas.height), 8);
          } else {
            // Bergantian: frame penuh, kotak tengah 60% (kode jauh), dan pita tengah vertikal (barcode 1D yang diputar).
            const vw = video.videoWidth, vh = video.videoHeight, k = n++ % 3;
            const [sx, sy, sw, sh] = k === 0 ? [0, 0, vw, vh] : k === 1 ? [vw * .2, vh * .2, vw * .6, vh * .6] : [vw * .25, 0, vw * .5, vh];
            const s = Math.min(1, 960 / sw);
            canvas.width = Math.round(sw * s); canvas.height = Math.round(sh * s);
            ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
            const h = await decodeImageData(ctx.getImageData(0, 0, canvas.width, canvas.height), true);
            if (h) {
              // ZXing hanya mengembalikan satu kode per gambar: periksa juga separuh-separuh frame yang sama
              // agar bila ada 2 stiker dalam bingkai, pengguna memilih sendiri (tidak asal ambil yang pertama).
              hits = [h];
              const fs = Math.min(1, 1280 / Math.max(vw, vh));
              canvas.width = Math.round(vw * fs); canvas.height = Math.round(vh * fs);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const cw = canvas.width, ch = canvas.height;
              for (const [x, y, w2, h2] of [[0, 0, cw / 2, ch], [cw / 2, 0, cw / 2, ch], [0, 0, cw, ch / 2], [0, ch / 2, cw, ch / 2]]) {
                const more = await decodeImageData(ctx.getImageData(x, y, w2, h2), false);
                if (more && !hits.some(z => z.text === more.text)) hits.push(more);
              }
            }
          }
          if (hits.length && !stop) { stop = true; onHits(hits); return; }
        } catch { /* frame dilewati */ } finally { busy = false; }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  })();
  return () => { stop = true; cancelAnimationFrame(raf); };
}

/** Membaca SEMUA kode dari satu gambar (unggahan/foto). Gambar dibagi beberapa potongan agar beberapa kode terbaca. */
export async function decodeImageFile(f: File): Promise<ScanHit[]> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    return await decodeImageAll(img, img.naturalWidth, img.naturalHeight);
  } finally { URL.revokeObjectURL(url); }
}

export async function decodeImageAll(src: CanvasImageSource, W: number, H: number): Promise<ScanHit[]> {
  const native = await loadNative();
  if (native) {
    try {
      const r = await native.detect(src);
      const hits = uniq(r.map((x: any) => ({ text: String(x.rawValue || ''), format: x.format })));
      if (hits.length) return hits;
    } catch { /* lanjut ke ZXing */ }
  }
  const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true })!;
  const cpp = await loadCpp().catch(() => null);
  if (cpp) {
    const s = Math.min(1, 2000 / Math.max(W, H));
    c.width = Math.max(1, Math.round(W * s)); c.height = Math.max(1, Math.round(H * s));
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const all = await cpp(ctx.getImageData(0, 0, c.width, c.height), 8);
    if (all.length) return all;
  }
  const grab = (x: number, y: number, w: number, h: number, max: number) => {
    const s = Math.min(1, max / Math.max(w, h));
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    ctx.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
    return ctx.getImageData(0, 0, c.width, c.height);
  };
  // Seluruh gambar + 4 potongan setengah (agar 2 kode dalam satu foto sama-sama terbaca) + pita tengah.
  // Grid 3×3 yang saling tumpang-tindih hanya dicoba bila belum ada kode sama sekali (kode kecil/jauh).
  const halves: [number, number, number, number][] = [[0, 0, W, H], [0, 0, W / 2, H], [W / 2, 0, W / 2, H], [0, 0, W, H / 2], [0, H / 2, W, H / 2],
    // pita tengah horizontal & vertikal: barcode 1D (tegak maupun diputar 90°) tetap utuh, latar bertekstur berkurang
    [W / 4, 0, W / 2, H], [0, H / 4, W, H / 2], [W * .2, H * .2, W * .6, H * .6]];
  const grid: [number, number, number, number][] = [];
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) grid.push([gx * W / 4, gy * H / 4, W / 2, H / 2]);
  const hits: ScanHit[] = [];
  const run = async (list: [number, number, number, number][]) => {
    for (const [x, y, w, h] of list) {
      const hit = await decodeImageData(grab(x, y, w, h, 1280), true);
      if (hit && !hits.some(z => z.text === hit.text)) hits.push(hit);
      if (hits.length >= 6) return;
    }
  };
  await run(halves);
  if (!hits.length) await run(grid);
  return hits;
}

/**
 * Mengubah teks hasil pindai menjadi kandidat kode dokumen. Bila isinya URL, diambil parameter id/doc/code/qr
 * atau segmen terakhir path-nya (stiker sering berisi tautan pelacakan).
 */
export function codeFromScan(raw: string): string {
  const t = raw.trim();
  if (/^https?:\/\//i.test(t)) {
    try {
      const u = new URL(t);
      for (const k of ['id', 'doc', 'code', 'kode', 'qr']) { const v = u.searchParams.get(k); if (v) return v.trim().toUpperCase(); }
      const seg = u.pathname.split('/').filter(Boolean).pop();
      if (seg) return decodeURIComponent(seg).trim().toUpperCase();
    } catch { /* bukan URL valid */ }
  }
  return t.toUpperCase();
}
