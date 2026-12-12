const { B, OUT, t, watch, login } = require('./lib.cjs');
module.exports = async function handoverSuite(br, bag) {
  console.log('\n# Handover: tombol konsisten & tanpa Scan QR di sisi kurir');
  for (const [w, h] of [[1440, 900], [1024, 800], [390, 844]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage();
    watch(p, 'handover-' + w, bag);
    await login(p, 'eko.prabowo', 'PISMART'); await p.goto(B + '/handover?tab=antar', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
    t(!(await p.locator('text=/Scan QR/i').count()), `${w}: halaman Handover kurir tanpa tombol Scan QR`);
    for (const v of ['Table', 'List', 'Cards']) {
      await p.getByRole('button', { name: v, exact: true }).click(); await p.waitForTimeout(300);
      const d = await p.$$eval('#list .rbtn, #list .ia', els => els.filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return { h: Math.round(r.height), fs: s.fontSize, br: s.borderRadius, lines: Math.round((e.querySelector('span')?.getBoundingClientRect().height || 0) / 13), k: e.className }; }));
      const hs = new Set(d.map(x => x.h)), fs = new Set(d.filter(x => /rbtn/.test(x.k)).map(x => x.fs)), rad = new Set(d.map(x => x.br));
      t(d.length > 0 && hs.size === 1 && fs.size === 1 && rad.size === 1 && d.every(x => x.lines <= 1), `${w} ${v}: ${d.length} tombol, tinggi ${[...hs]}px, font ${[...fs]}, radius ${[...rad]}, teks 1 baris`);
      if (v === 'Table' && w >= 1025) { const ws = new Set(await p.$$eval('#list .rbtn', e => e.map(x => Math.round(x.getBoundingClientRect().width)))); t(ws.size === 1, `${w} Table: lebar tombol aksi sama (${[...ws]}px)`); }
      await p.locator('#list').screenshot({ path: `${OUT}/handover-${w}-${v.toLowerCase()}.png` });
    }
    await p.getByRole('button', { name: 'Table', exact: true }).click();
    await p.locator('#list .rbtn.pri').first().click(); await p.waitForTimeout(500);
    const txt = await p.textContent('#modal');
    t(!/QR/i.test(txt) && /Foto Dokumen/.test(txt), `${w}: modal Bukti Penyerahan tanpa Scan QR, alur foto/wajah tetap`);
    await ctx.close();
  }
};
