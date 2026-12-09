'use client';
/* Utilitas kamera: buka stream, pemindai QR nyata, dan deteksi wajah nyata (MediaPipe). */

export const camErr = (e: any) => ({
  NotAllowedError: 'Izin kamera ditolak. Aktifkan izin kamera pada browser, lalu coba lagi.',
  NotFoundError: 'Kamera tidak ditemukan pada perangkat ini.',
  NotReadableError: 'Kamera sedang dipakai aplikasi lain.',
  OverconstrainedError: 'Kamera tidak mendukung resolusi yang diminta.',
  NoApi: 'Browser tidak mendukung kamera (butuh HTTPS atau localhost).',
  ModelError: 'Modul deteksi wajah gagal dimuat. Periksa koneksi lalu coba lagi.',
} as Record<string, string>)[e && e.name] || 'Kamera tidak dapat dibuka.';

export async function openStream(facing: 'user' | 'environment') {
  if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NoApi' };
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e: any) {
    if (e?.name === 'OverconstrainedError') return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    throw e;
  }
}
export const stopStream = (s: MediaStream | null) => s?.getTracks().forEach(t => t.stop());

/** Perkecil gambar (maks. lebar 480 px) lalu jadikan JPEG data URL. */
export function shrink(src: CanvasImageSource, w: number, h: number, max = 480) {
  const s = Math.min(1, max / w), c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

/* ======================= QR ======================= */
/**
 * Memindai QR terus-menerus dari <video>. Pakai BarcodeDetector bawaan bila ada (Chrome Android/macOS),
 * jika tidak pakai jsQR (JavaScript murni) sehingga jalan juga di iPhone/Safari, Firefox, dan Chrome Windows.
 * Mengembalikan fungsi untuk menghentikan pemindaian.
 */
export function startQrScan(video: HTMLVideoElement, onCode: (text: string) => void, onEngine?: (name: string) => void) {
  let stop = false, raf = 0, last = 0;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  (async () => {
    let native: any = null;
    const BD = (window as any).BarcodeDetector;
    if (BD) {
      try { if ((await BD.getSupportedFormats?.())?.includes('qr_code')) native = new BD({ formats: ['qr_code'] }); } catch { native = null; }
    }
    const jsQR = native ? null : (await import('jsqr')).default;
    onEngine?.(native ? 'BarcodeDetector' : 'jsQR');
    const tick = async (t: number) => {
      if (stop) return;
      if (t - last > 160 && video.readyState >= 2 && video.videoWidth) {
        last = t;
        try {
          if (native) {
            const r = await native.detect(video);
            if (r.length && r[0].rawValue) { stop = true; return onCode(String(r[0].rawValue)); }
          } else if (jsQR) {
            const s = Math.min(1, 720 / video.videoWidth);
            canvas.width = Math.round(video.videoWidth * s); canvas.height = Math.round(video.videoHeight * s);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
            if (r?.data) { stop = true; return onCode(r.data); }
          }
        } catch { /* frame dilewati */ }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  })();
  return () => { stop = true; cancelAnimationFrame(raf); };
}

/** Membaca QR dari file gambar (untuk perangkat tanpa kamera / kamera gagal). */
export async function decodeQrFromFile(f: File): Promise<string | null> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const s = Math.min(1, 1280 / img.width), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height);
    const jsQR = (await import('jsqr')).default;
    return jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' })?.data || null;
  } finally { URL.revokeObjectURL(url); }
}

/* ======================= WAJAH ======================= */
let detectorP: Promise<any> | null = null;

/** Memuat MediaPipe Face Detector (BlazeFace) yang di-host sendiri dari /mediapipe dan /models. */
export function loadFaceDetector() {
  if (!detectorP) {
    detectorP = (async () => {
      const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
      const fileset = await FilesetResolver.forVisionTasks('/mediapipe');
      return FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: '/models/blaze_face_short_range.tflite', delegate: 'CPU' },
        runningMode: 'VIDEO',
        minDetectionConfidence: 0.6,
      });
    })().catch(e => { detectorP = null; console.error(e); throw { name: 'ModelError' }; });
  }
  return detectorP;
}

export type FaceState =
  | { kind: 'loading' } | { kind: 'none' } | { kind: 'many'; n: number }
  | { kind: 'far' } | { kind: 'offcenter' } | { kind: 'dark' }
  | { kind: 'hold'; progress: number } | { kind: 'ok' };

export const faceMsg = (s: FaceState) => ({
  loading: 'Memuat pendeteksi wajah...',
  none: 'Wajah belum terdeteksi. Hadapkan wajah ke kamera.',
  many: 'Terdeteksi lebih dari satu wajah. Pastikan hanya penerima di depan kamera.',
  far: 'Wajah terlalu jauh. Dekatkan wajah ke kamera.',
  offcenter: 'Posisikan wajah di tengah bingkai.',
  dark: 'Cahaya terlalu gelap. Cari tempat yang lebih terang.',
  hold: 'Wajah terdeteksi. Tahan posisi...',
  ok: 'Wajah terverifikasi terdeteksi.',
} as Record<string, string>)[s.kind];

/**
 * Deteksi wajah terus-menerus. Foto diambil OTOMATIS hanya bila tepat 1 wajah terdeteksi,
 * cukup dekat, di tengah, cukup terang, dan stabil ±0,8 detik. onBox dipakai untuk menggambar kotak.
 */
export function startFaceScan(
  video: HTMLVideoElement,
  cb: { onState: (s: FaceState) => void; onBox: (b: { x: number; y: number; w: number; h: number } | null) => void; onCapture: (dataUrl: string, score: number) => void; onError: (e: any) => void },
) {
  let stop = false, raf = 0, last = 0, stable = 0, lastTs = -1;
  const NEED = 8; // jumlah frame berturut-turut (±0,8 detik)
  const probe = document.createElement('canvas'); probe.width = 32; probe.height = 32;
  const pctx = probe.getContext('2d', { willReadFrequently: true })!;
  const brightness = () => {
    pctx.drawImage(video, 0, 0, 32, 32);
    const d = pctx.getImageData(0, 0, 32, 32).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    return s / (d.length / 4);
  };
  cb.onState({ kind: 'loading' });
  loadFaceDetector().then(det => {
    const tick = (t: number) => {
      if (stop) return;
      if (t - last > 100 && video.readyState >= 2 && video.videoWidth) {
        last = t;
        const ts = Math.max(performance.now(), lastTs + 1); lastTs = ts;
        const res = det.detectForVideo(video, ts);
        const faces = (res?.detections || []).filter((f: any) => (f.categories?.[0]?.score ?? 0) >= 0.7);
        const W = video.videoWidth, H = video.videoHeight;
        let st: FaceState;
        if (!faces.length) { st = { kind: 'none' }; cb.onBox(null); }
        else if (faces.length > 1) { st = { kind: 'many', n: faces.length }; cb.onBox(null); }
        else {
          const b = faces[0].boundingBox, cx = (b.originX + b.width / 2) / W, cy = (b.originY + b.height / 2) / H;
          cb.onBox({ x: b.originX / W, y: b.originY / H, w: b.width / W, h: b.height / H });
          if (b.width / W < 0.16) st = { kind: 'far' };
          else if (Math.abs(cx - 0.5) > 0.2 || Math.abs(cy - 0.5) > 0.25) st = { kind: 'offcenter' };
          else if (brightness() < 45) st = { kind: 'dark' };
          else st = { kind: 'hold', progress: 0 };
        }
        if (st.kind === 'hold') {
          stable++;
          if (stable >= NEED) {
            stop = true;
            cb.onState({ kind: 'ok' });
            return cb.onCapture(shrink(video, W, H, 640), faces[0].categories[0].score);
          }
          st = { kind: 'hold', progress: stable / NEED };
        } else stable = 0;
        cb.onState(st);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }).catch(e => { if (!stop) cb.onError(e); });
  return () => { stop = true; cancelAnimationFrame(raf); };
}
