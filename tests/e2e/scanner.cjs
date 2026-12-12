const { B, OUT, t, watch, login, path } = require('./lib.cjs');
const fs = require('fs');
const DIR = path.join(__dirname, '..', 'fixtures', 'barcodes');
// Diharapkan terbaca (format → isi). Code 93 & UPC-E: keterbatasan ZXing-js (lihat laporan), dicatat terpisah.
const EXPECT = { aztec: 'DOTS-AZ-0101', codabar: 'A40156B', code128: 'KJG-REG-2026', code39: 'DOC12345L', datamatrix: 'DOTS-DM-0101', ean13: '8991234567891', ean8: '12345670', itf: '12345678', pdf417: 'DOTS-PDF-0101', 'qr-url': 'DOTS-STK-0777', upca: '012345678905' };
const KNOWN_GAP = ['code93', 'upce'];
async function openScanner(p) {
  await p.goto(B + '/registration', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Tambah Dokumen' }).click(); await p.getByText('Scan Barcode / QR', { exact: true }).click();
  await p.getByRole('button', { name: 'Buka Kamera' }).click();
}
module.exports = async function scannerSuite(br, bag) {
  console.log('\n# Pemindai barcode multi-format (Registrasi)');
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } }), p = await ctx.newPage();
  watch(p, 'scanner', bag);
  await login(p, 'rina.marlina', 'PISMART');
  await openScanner(p); await p.waitForSelector('.bsc-e', { timeout: 10000 }).catch(() => null);
  t(/Kamera tidak ditemukan/.test(await p.textContent('.bsc').catch(() => '')) && await p.locator('.bsc-e button').count() === 1, 'tanpa kamera: pesan jelas + tombol Coba lagi + opsi baca dari gambar');
  await p.screenshot({ path: `${OUT}/scanner-no-camera.png` });
  for (const f of fs.readdirSync(DIR).sort().filter(f => !process.env.ONLY || f.includes(process.env.ONLY))) {
    const name = f.replace(/\.jpg$/, ''), base = name.replace(/-rot90$/, '');
    await openScanner(p); await p.waitForSelector('.bsc input[type=file]', { state: 'attached' });
    const t0 = Date.now(); await p.setInputFiles('.bsc input[type=file]', path.join(DIR, f));
    await p.waitForFunction(() => /Berhasil Dipindai|kode terdeteksi|Tidak ada barcode|terbaca: "/.test(document.querySelector('#modal')?.textContent || ''), null, { timeout: 60000 }).catch(() => null);
    const txt = (await p.textContent('#modal')).replace(/\s+/g, ' '), ms = Date.now() - t0;
    if (base === 'two-qr-rotated') {
      const opts = await p.$$eval('.bsc-h .mono', e => e.map(x => x.textContent));
      t(opts.includes('DOTS-STK-0501') && opts.includes('DOTS-STK-0502'), `${f}: 2 QR miring dalam satu foto → keduanya terdeteksi, pengguna memilih (${ms} ms)`, opts.join(','));
      await p.screenshot({ path: `${OUT}/scanner-two-qr.png` });
      await p.locator('.bsc-h').first().click(); await p.waitForSelector('text=Berhasil Dipindai');
      await p.getByRole('button', { name: 'Gunakan Data Ini' }).click(); await p.waitForTimeout(300);
      t(/DOTS-STK-0501/.test(await p.textContent('.card')), 'kode terpilih otomatis mengisi form registrasi');
    } else if (base === 'nocode') {
      t(/Tidak ada barcode\/QR yang dikenali/.test(txt), `${f}: gambar tanpa kode → pesan "tidak dikenali" (${ms} ms)`);
    } else if (EXPECT[base]) {
      t(txt.includes('Berhasil Dipindai') && txt.includes(EXPECT[base]), `${f}: terbaca ${EXPECT[base]} (${ms} ms)`, txt.slice(0, 260));
    } else if (KNOWN_GAP.includes(base)) {
      console.log(`  INFO ${f}: ${txt.includes('Berhasil') ? 'terbaca' : 'tidak terbaca (keterbatasan ZXing-js, didukung BarcodeDetector bawaan Chrome Android/macOS)'}`);
    }
  }
  // kode valid tapi format ID tidak sesuai
  await ctx.close();
};
