const { B, OUT, t, watch, login } = require('./lib.cjs');
module.exports = async function masterSuite(br, bag) {
  console.log('\n# Master Data – ID otomatis');
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } }), p = await ctx.newPage();
  watch(p, 'master', bag);
  await login(p, 'rina.marlina', 'PISMART');
  for (const [href, add, pre, extra] of [['/master/jenis', 'Tambah Jenis', 'JD-', null], ['/master/kurir', 'Tambah Kurir', 'KR-', '0812-0000-1111']]) {
    await p.goto(B + href, { waitUntil: 'networkidle' });
    const ids = await p.$$eval('table .id', e => e.map(x => x.textContent.trim()));
    const exp = pre + String(Math.max(0, ...ids.map(i => +i.replace(/\D/g, '') || 0)) + 1).padStart(3, '0');
    await p.getByRole('button', { name: add }).click();
    const idIn = p.locator('.card .form .f').first().locator('input');
    const ro = await idIn.evaluate(e => e.readOnly), v0 = await idIn.inputValue();
    await idIn.click({ force: true }).catch(() => null); await p.keyboard.type('XYZ'); const v1 = await idIn.inputValue();
    const lbl = await p.locator('.card .form .f').first().textContent();
    t(ro && v0 === exp && v1 === exp && !/otomatis/i.test(lbl), `${href}: field ID terisi otomatis (${v0}), read-only, tidak bisa diketik, tanpa teks keterangan`);
    const ins = p.locator('.card .form .f input:not([readonly])');
    await ins.nth(0).fill('Uji Otomatis ' + pre); if (extra) await ins.nth(1).fill(extra);
    await p.getByRole('button', { name: /Simpan/ }).first().click(); await p.waitForSelector('#modal .btn:not(.o)');
    await p.locator('#modal .btn:not(.o)').last().click(); await p.waitForTimeout(800);
    if (extra) { await p.locator('#modal .btn:not(.o)').last().click().catch(() => null); await p.waitForTimeout(300); }
    const after = await p.$$eval('table .id', e => e.map(x => x.textContent.trim()));
    t(after.includes(exp) && after.length === ids.length + 1, `${href}: data baru tersimpan di database dengan ID ${exp}`);
    if (href === '/master/jenis') await p.screenshot({ path: `${OUT}/master-jenis-id-otomatis.png` });
  }
  // dua penyimpanan bersamaan → ID berbeda (dikunci di server)
  const res = await p.evaluate(async () => {
    const one = n => fetch('/api/master/jenis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'JD-001', nama: 'Paralel ' + n }) }).then(r => r.json());
    return Promise.all([one(1), one(2), one(3)]);
  });
  const got = res.map(r => r.id);
  t(got.every(Boolean) && new Set(got).size === 3 && !got.includes('JD-001'), `3 penyimpanan bersamaan → 3 ID berbeda (${got.join(', ')}), ID dari klien diabaikan`);
  await ctx.close();
};
