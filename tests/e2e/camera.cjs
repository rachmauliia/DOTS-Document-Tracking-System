// Uji kamera langsung memakai kamera palsu Chromium yang memutar video y4m dari gambar fixture (butuh ffmpeg).
const { chromium, B, OUT, t, watch, login, path } = require('./lib.cjs');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os');
const FIX = path.join(__dirname, '..', 'fixtures', 'barcodes');
module.exports = async function cameraSuite(_br, bag) {
  console.log('\n# Kamera langsung (kamera palsu Chromium)');
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.log('  SKIP ffmpeg tidak tersedia'); return; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dots-cam-'));
  const cases = [['two-qr-rotated.jpg', /DOTS-STK-050[12]/, 'pick'], ['code128-rot90.jpg', /KJG-REG-2026/, 'ok'], ['code93.jpg', /DOC93/, 'ok'], ['upce-rot90.jpg', /01234565/, 'ok'], ['ean13.jpg', /8991234567891/, 'ok']];
  for (const [img, re, mode] of cases) {
    const y4m = path.join(tmp, img + '.y4m');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', path.join(FIX, img), '-t', '2', '-r', '10', '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=gray', '-pix_fmt', 'yuv420p', y4m]);
    const br = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + y4m] });
    const ctx = await br.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['camera'], extraHTTPHeaders: { 'x-real-ip': '10.8.0.' + cases.findIndex(c => c[0] === img) } });
    const p = await ctx.newPage(); watch(p, 'camera-' + img, bag);
    await login(p, 'rina.marlina', 'PISMART');
    await p.goto(B + '/registration', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Tambah Dokumen' }).click(); await p.getByText('Scan Barcode / QR', { exact: true }).click();
    const t0 = Date.now(); await p.getByRole('button', { name: 'Aktifkan Kamera' }).click();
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
  // Hentikan / aktifkan kamera berulang (gambar tanpa kode agar kamera tetap memindai)
  {
    const y4m = path.join(tmp, 'nocode.y4m');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', path.join(FIX, 'nocode.jpg'), '-t', '2', '-r', '10', '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=gray', '-pix_fmt', 'yuv420p', y4m]);
    const br = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + y4m] });
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'], extraHTTPHeaders: { 'x-real-ip': '10.8.1.1' } });
    const p = await ctx.newPage(); watch(p, 'camera-stop', bag);
    const liveN = () => p.evaluate(() => [...document.querySelectorAll('video')].filter(v => v.srcObject && v.srcObject.getVideoTracks().some(tr => tr.readyState === 'live')).length);
    await login(p, 'rina.marlina', 'PISMART');
    await p.goto(B + '/registration', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Tambah Dokumen' }).click(); await p.getByText('Scan Barcode / QR', { exact: true }).click();
    await p.getByRole('button', { name: 'Aktifkan Kamera' }).click();
    let ok = true;
    for (let i = 0; i < 3; i++) {
      await p.waitForFunction(() => [...document.querySelectorAll('video')].some(v => v.srcObject && v.readyState >= 2), null, { timeout: 15000 }).catch(() => { ok = false; });
      await p.waitForTimeout(600);
      await p.getByRole('button', { name: 'Hentikan Kamera' }).click(); await p.waitForTimeout(300);
      if (await liveN() !== 0 || !(await p.locator('text=Kamera dihentikan').count())) ok = false;
      await p.getByRole('button', { name: 'Aktifkan Kamera' }).click();
    }
    t(ok, 'kamera: tombol Hentikan/Aktifkan Kamera bekerja 3× berturut-turut, stream benar-benar mati saat dihentikan');
    const sw = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    t(sw, 'kamera: modal pemindai muat di layar ponsel 390px tanpa scroll horizontal');
    await p.screenshot({ path: `${OUT}/scanner-mobile-camera.png` });
    await ctx.close(); await br.close();
  }
  // Scan wajah kurir (MediaPipe): deteksi berjalan tanpa console error
  {
    const y4m = path.join(tmp, 'nocode.y4m');
    const br = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + y4m] });
    const ctx = await br.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['camera'], extraHTTPHeaders: { 'x-real-ip': '10.8.1.2' } });
    const p = await ctx.newPage();
    // Peringatan bawaan MediaPipe/Chromium saat membuat konteks WebGL (bukan error aplikasi) dicatat terpisah, tidak disembunyikan.
    const KNOWN_WARN = /^W\d{4} .*(gl_context\.cc|inference_feedback_manager\.cc)|GL Driver Message .*Performance/;
    watch(p, 'face', bag, KNOWN_WARN);
    const logs = []; p.on('console', m => logs.push([m.type(), m.text()]));
    await login(p, 'eko.prabowo', 'PISMART');
    await p.goto(B + '/handover?tab=antar', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Table', exact: true }).click().catch(() => null);
    await p.locator('#list tr', { hasText: 'DOTS-0111' }).locator('.rbtn.pri').first().click(); await p.waitForTimeout(400);
    await p.getByRole('button', { name: 'Mulai Scan Wajah' }).click();
    await p.waitForFunction(() => /Wajah belum terdeteksi|Hadapkan wajah/.test(document.querySelector('#modal')?.textContent || ''), null, { timeout: 30000 }).catch(() => null);
    await p.waitForTimeout(2500); // beberapa siklus detectForVideo
    const st = await p.textContent('#modal');
    const kw = logs.filter(([k, x]) => k === 'warning' && KNOWN_WARN.test(x));
    if (kw.length) console.log(`  INFO wajah: ${kw.length} peringatan kuning bawaan MediaPipe/Chromium (WebGL), bukan error: ` + [...new Set(kw.map(x => x[1].replace(/^W\d{4} [\d:.]+ \d+ /, '').slice(0, 70)))].join(' | '));
    const xnnErr = logs.filter(([k, x]) => k === 'error' && /XNNPACK|TensorFlow Lite/.test(x)).length, xnnInfo = logs.filter(([k, x]) => k === 'info' && /XNNPACK/.test(x)).length;
    t(/Wajah belum terdeteksi/.test(st) && xnnErr === 0 && !logs.some(([k]) => k === 'error'), `wajah: detektor MediaPipe berjalan (status "Wajah belum terdeteksi"), 0 console error (log TFLite tercatat sbg info: ${xnnInfo})`);
    await p.getByRole('button', { name: 'Batal' }).first().click(); await p.waitForTimeout(300);
    const live = await p.evaluate(() => [...document.querySelectorAll('video')].filter(v => v.srcObject && v.srcObject.getVideoTracks().some(tr => tr.readyState === 'live')).length);
    t(live === 0, 'wajah: Batal menghentikan kamera');
    await p.getByRole('button', { name: 'Mulai Scan Wajah' }).click(); await p.waitForTimeout(2500);
    t(/Wajah belum terdeteksi|Hadapkan/.test(await p.textContent('#modal')), 'wajah: scan wajah dapat dibuka ulang (pemakaian berulang)');
    await p.locator('#modal .x').first().click(); await p.waitForTimeout(300);
    t(await p.evaluate(() => document.querySelectorAll('video').length) === 0, 'wajah: menutup modal menghentikan kamera');
    await ctx.close(); await br.close();
  }
  fs.rmSync(tmp, { recursive: true, force: true });
};
