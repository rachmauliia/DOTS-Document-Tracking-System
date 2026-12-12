const { OUT, t, watch, login } = require('./lib.cjs');
module.exports = async function chartSuite(br, bag) {
  console.log('\n# Grafik dashboard interaktif');
  for (const [w, h] of [[1440, 900], [820, 1180], [390, 844]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage();
    watch(p, 'chart-' + w, bag);
    await login(p, 'rina.marlina', 'PISMART'); await p.waitForSelector('.ap .trend svg'); await p.waitForTimeout(400);
    const bars = () => p.$$eval('.trend svg .hit', e => e.length), tot = () => p.$eval('.dn svg text', e => +e.textContent);
    t(await bars() === 7, `${w}: default 7 hari → 7 batang`);
    await p.locator('.ap').screenshot({ path: `${OUT}/chart-${w}.png` });
    const hits = p.locator('.trend .hit');
    const idx = await p.$$eval('.trend .hit', e => e.findIndex(x => !/: 0 aktivitas/.test(x.getAttribute('aria-label'))));
    await hits.nth(idx).hover(); await p.waitForTimeout(100);
    t(/Total/.test(await p.textContent('.ctip').catch(() => '')), `${w}: tooltip saat hover`);
    if (w === 1440) await p.locator('.ap').screenshot({ path: `${OUT}/chart-tooltip-${w}.png` });
    await hits.nth(idx).click(); await p.waitForTimeout(150);
    const n = await p.locator('.adt-l li').count(), lab = await hits.nth(idx).getAttribute('aria-label');
    t(n > 0 && lab.includes(': ' + n + ' aktivitas'), `${w}: klik batang → detail ${n} aktivitas sesuai data`);
    await p.locator('.adt-l button').first().click(); await p.waitForTimeout(300);
    t(await p.locator('#modal > *').count() > 0, `${w}: klik item detail membuka dokumen`);
    await p.locator('#modal .x').first().click().catch(() => {}); await p.waitForTimeout(200);
    await p.getByRole('radio', { name: '30 hari' }).click(); t(await bars() === 30, `${w}: 30 hari → 30 batang`);
    await p.getByRole('radio', { name: 'Mingguan' }).click(); const wk = await bars(); t(wk >= 5 && wk <= 6, `${w}: mingguan → ${wk} batang`);
    await p.getByRole('radio', { name: '90 hari' }).click(); t(await bars() >= 13, `${w}: 90 hari → ${await bars()} minggu`);
    const t0 = await tot(); await p.locator('.lgd.tg button').first().click(); const t1 = await tot();
    t(t1 < t0 && await p.locator('.lgd.tg button').first().getAttribute('aria-pressed') === 'false', `${w}: toggle legenda (${t0} → ${t1})`);
    await p.locator('.af select').nth(0).selectOption('konf'); t(await p.locator('.lgd.tg button').count() === 1, `${w}: filter jenis aktivitas`);
    await p.locator('.af select').nth(0).selectOption('all'); await p.locator('.af select').nth(1).selectOption('Selesai'); const ts = await tot();
    t(ts > 0 && ts < t0, `${w}: filter status dokumen (Selesai → ${ts})`);
    await p.locator('.dnl li button').nth(1).click(); t(await p.locator('.adt').count() === 1, `${w}: klik komposisi → detail jenis`);
    await p.getByRole('radio', { name: 'Kustom' }).click(); await p.fill('input[aria-label="Tanggal awal"]', '2020-01-01'); await p.fill('input[aria-label="Tanggal akhir"]', '2020-01-31'); await p.waitForTimeout(200);
    t(/Tidak ada aktivitas pada filter ini/.test(await p.textContent('.ap')), `${w}: rentang kosong → empty state (tanpa data dummy)`);
    await p.getByRole('button', { name: 'Reset filter' }).first().click(); await p.waitForSelector('.trend svg .hit'); await p.waitForTimeout(150); t(await bars() === 7, `${w}: reset filter`);
    await hits.nth(idx).focus(); await p.keyboard.press('Enter'); t(await p.locator('.adt').count() === 1 && await p.locator('.ctip').count() === 1, `${w}: dapat dioperasikan keyboard`);
    t(await p.evaluate(() => document.documentElement.scrollWidth) <= w, `${w}: responsif tanpa scroll horizontal`);
    await ctx.close();
  }
};
