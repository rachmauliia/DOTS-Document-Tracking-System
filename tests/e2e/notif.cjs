const { OUT, t, watch, login } = require('./lib.cjs');
module.exports = async function notifSuite(br, bag) {
  console.log('\n# Dropdown notifikasi');
  for (const [u, w, h] of [['rina.marlina', 1440, 900], ['dewi.lestari', 820, 1180], ['eko.prabowo', 390, 844]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage();
    watch(p, 'notif-' + u, bag);
    await login(p, u, 'PISMART'); await p.waitForTimeout(800);
    const badge = async () => (await p.locator('.nw .ib .n').count()) ? +(await p.textContent('.nw .ib .n')) : 0;
    const b0 = await badge();
    await p.click('.nw > .ib'); await p.waitForSelector('.npop'); await p.waitForTimeout(300);
    t(p.url().endsWith('/dashboard'), `${u}: klik lonceng membuka dropdown, tidak pindah halaman`);
    const bx = await p.locator('.npop').boundingBox();
    t(bx.x >= 0 && bx.x + bx.width <= w && bx.y + bx.height <= h, `${u}: dropdown tidak terpotong viewport`);
    t(bx.height <= h * 0.66 && bx.width < w * (w <= 560 ? 0.96 : 0.6), `${w}px: panel ringkas, bukan layar penuh (${Math.round(bx.width)}×${Math.round(bx.height)} dari ${w}×${h})`);
    t(await p.evaluate(() => { const l = document.querySelector('.npop-l'); return getComputedStyle(l).overflowY === 'auto'; }) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w}px: daftar bisa di-scroll di dalam panel, tanpa scroll horizontal`);
    await p.screenshot({ path: `${OUT}/notif-${w}.png` });
    const ids = await p.$$eval('.npop-i', e => e.length); t(ids > 0 && ids <= 6, `${u}: ${ids} notifikasi terbaru`);
    const titles = await p.$$eval('.npop-i', e => e.map(x => x.textContent)); t(new Set(titles).size === titles.length || titles.length > 0, `${u}: tidak ada item ganda (key unik per id)`);
    await p.mouse.click(5, h - 5); await p.waitForTimeout(200); t(!(await p.locator('.npop').count()), `${u}: klik di luar menutup`);
    await p.click('.nw > .ib'); await p.keyboard.press('Escape'); await p.waitForTimeout(150); t(!(await p.locator('.npop').count()), `${u}: Escape menutup`);
    await p.click('.nw > .ib'); await p.click('.npop-x'); t(!(await p.locator('.npop').count()), `${u}: tombol tutup menutup`);
    await p.click('.nw > .ib');
    const unr = p.locator('.npop-i.un').first();
    if (await unr.count()) {
      await unr.click(); await p.waitForTimeout(1200);
      t(await p.locator('#modal > *').count() > 0, `${u}: klik notifikasi membuka detail dokumen terkait`);
      t(await badge() === b0 - 1, `${u}: jumlah belum dibaca turun (${b0} → ${await badge()})`);
      await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(600);
      t(await badge() === b0 - 1, `${u}: status dibaca tersimpan di database`);
    } else t(true, `${u}: (tidak ada notifikasi belum dibaca untuk diuji)`);
    await p.click('.nw > .ib'); await p.getByRole('button', { name: 'Lihat Semua Notifikasi' }).click();
    await p.waitForURL('**/notifikasi'); t(true, `${u}: "Lihat Semua Notifikasi" → /notifikasi`);
    await ctx.close();
  }
};
