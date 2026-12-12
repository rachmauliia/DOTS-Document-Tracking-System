// Uji kamera langsung memakai kamera palsu Chromium yang memutar video y4m dari gambar fixture (butuh ffmpeg).
const { chromium, B, OUT, t, watch, login, path } = require('./lib.cjs');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os');
const FIX = path.join(__dirname, '..', 'fixtures', 'barcodes');
module.exports = async function cameraSuite(_br, bag) {
  console.log('\n# Kamera langsung (kamera palsu Chromium)');
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.log('  SKIP ffmpeg tidak tersedia'); return; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dots-cam-'));
  const cases = [['two-qr-rotated.jpg', /DOTS-STK-050[12]/, 'pick'], ['code128-rot90.jpg', /KJG-REG-2026/, 'ok'], ['ean13.jpg', /8991234567891/, 'ok']];
  for (const [img, re, mode] of cases) {
    const y4m = path.join(tmp, img + '.y4m');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', path.join(FIX, img), '-t', '2', '-r', '10', '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=gray', '-pix_fmt', 'yuv420p', y4m]);
    const br = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + y4m] });
    const ctx = await br.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['camera'], extraHTTPHeaders: { 'x-real-ip': '10.8.0.' + cases.findIndex(c => c[0] === img) } });
    const p = await ctx.newPage(); watch(p, 'camera-' + img, bag);
    await login(p, 'rina.marlina', 'PISMART');
    await p.goto(B + '/registration', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Tambah Dokumen' }).click(); await p.getByText('Scan Barcode / QR', { exact: true }).click();
    const t0 = Date.now(); await p.getByRole('button', { name: 'Buka Kamera' }).click();
    await p.waitForFunction(() => /Berhasil Dipindai|kode terdeteksi|terbaca: "/.test(document.querySelector('#modal')?.textContent || ''), null, { timeout: 30000 }).catch(() => null);
    const txt = await p.textContent('#modal'), ms = Date.now() - t0;
    t(re.test(txt) && (mode === 'pick' ? /kode terdeteksi/.test(txt) : /Berhasil Dipindai/.test(txt)), `kamera: ${img} terbaca langsung dari video (${ms} ms)`, txt.slice(0, 160));
    if (img.startsWith('two')) await p.screenshot({ path: `${OUT}/camera-two-qr.png` });
    const live = await p.evaluate(() => [...document.querySelectorAll('video')].filter(v => v.srcObject && v.srcObject.getVideoTracks().some(tr => tr.readyState === 'live')).length);
    t(live === 0, `kamera: stream dimatikan setelah kode terbaca (${img})`);
    if (img === 'ean13.jpg') {
      // tutup modal saat kamera aktif → stream wajib berhenti
      await p.getByRole('button', { name: 'Scan Ulang' }).click(); await p.waitForSelector('.bsc video'); await p.waitForTimeout(300);
      await p.locator('#modal .x').first().click(); await p.waitForTimeout(300);
      const tracks = await p.evaluate(() => document.querySelectorAll('video').length);
      t(tracks === 0, 'kamera: menutup modal menghentikan kamera');
    }
    await br.close();
  }
  fs.rmSync(tmp, { recursive: true, force: true });
};
