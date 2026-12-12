const { B, OUT, t, watch, login } = require('./lib.cjs');
module.exports = async function masterSuite(br, bag) {
  console.log('\n# Master Data – ID otomatis');
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } }), p = await ctx.newPage();
  watch(p, 'master', bag);
  await login(p, 'rina.marlina', 'PISMART');
  const fills = {
    'JD-': async ins => { await ins.nth(0).fill('Uji Otomatis JD-'); },
    'KR-': async ins => {
      await ins.nth(0).fill('Uji Otomatis KR-'); await ins.nth(1).fill('0812-0000-1111');
      await ins.nth(2).click(); await p.keyboard.type('keu');
      const opts = await p.$$eval('.dpk .cbl li[role=option]', e => e.map(x => x.textContent));
      t(opts.length >= 1 && opts.every(o => /keu/i.test(o)) && !opts.some(o => /\(ADM\)/.test(o)), `Pilihan departemen kurir bisa dicari ("keu" → ${opts.length} hasil) dan tidak memuat ADM`);
      await p.keyboard.press('Enter');
    },
    'DEP-': async ins => { const u = Date.now().toString(36).slice(-4).toUpperCase(); await ins.nth(0).fill('U' + u); await ins.nth(1).fill('Dept. Uji Otomatis ' + u); },
  };
  for (const [href, add, pre, pad] of [['/master/jenis', 'Tambah Jenis', 'JD-', 3], ['/master/kurir', 'Tambah Kurir', 'KR-', 3], ['/master/departemen', 'Tambah Departemen', 'DEP-', 2]]) {
    const extra = pre === 'KR-';
    await p.goto(B + href, { waitUntil: 'networkidle' });
    const ids = await p.$$eval('table .id', e => e.map(x => x.textContent.trim()));
    const exp = pre + String(Math.max(0, ...ids.map(i => +i.replace(/\D/g, '') || 0)) + 1).padStart(pad, '0');
    await p.getByRole('button', { name: add }).click();
    const idIn = p.locator('.card .form .f').first().locator('input');
    const ro = await idIn.evaluate(e => e.readOnly), v0 = await idIn.inputValue();
    await idIn.click({ force: true }).catch(() => null); await p.keyboard.type('XYZ'); const v1 = await idIn.inputValue();
    const lbl = await p.locator('.card .form .f').first().textContent();
    t(ro && v0 === exp && v1 === exp && !/otomatis/i.test(lbl), `${href}: field ID terisi otomatis (${v0}), read-only, tidak bisa diketik, tanpa teks keterangan`);
    const ins = p.locator('.card .form .f input:not([readonly])');
    await fills[pre](ins);
    await p.getByRole('button', { name: /Simpan/ }).first().click(); await p.waitForSelector('#modal .btn:not(.o)');
    await p.locator('#modal .btn:not(.o)').last().click(); await p.waitForTimeout(800);
    if (extra) { await p.locator('#modal .btn:not(.o)').last().click().catch(() => null); await p.waitForTimeout(300); }
    const after = await p.$$eval('table .id', e => e.map(x => x.textContent.trim()));
    t(after.includes(exp) && after.length === ids.length + 1, `${href}: data baru tersimpan di database dengan ID ${exp}`);
    if (href === '/master/jenis') await p.screenshot({ path: `${OUT}/master-jenis-id-otomatis.png` });
    const hint = await p.evaluate(() => document.body.innerText);
    t(!/Akun kurir terhubung lewat Nomor ID|Kerahasiaan dokumen \(Umum\/Rahasia\) dipilih/i.test(hint), `${href}: keterangan panjang di bagian bawah sudah dihapus`);
  }
  // 35 departemen bawaan
  await p.goto(B + '/master/departemen', { waitUntil: 'networkidle' });
  const rows = await p.$$eval('table tbody tr', e => e.map(x => x.textContent));
  const must = ['Dept. Administrasi Korporat', 'Fungsional Tata Kelola & Kepatuhan', 'Dept. Riset'];
  t(rows.length >= 36 && must.every(m => rows.some(r => r.includes(m))), `Master Departemen memuat 35 departemen bawaan + 1 uji (${rows.length} baris)`);
  await p.screenshot({ path: `${OUT}/master-departemen.png`, fullPage: true });
  // Server menolak kurir dari departemen ADM dan penghapusan departemen yang masih dipakai
  // lewat request context (cookie sesi sama) agar penolakan yang memang disengaja tidak tercatat sbg error konsol browser
  const j = async r => [r.status(), (await r.json()).error || ''];
  const api = { adm: await j(await p.request.post(B + '/api/master/kurir', { data: { nama: 'X', hp: '0812-0000-2222', deptId: 'DEP-05' } })),
    del: await j(await p.request.delete(B + '/api/master/dept/DEP-05')) };
  t(api.adm[0] >= 400 && api.del[0] >= 400, `Server menolak kurir dari ADM (${api.adm[0]}: ${api.adm[1]}) & hapus departemen ADM (${api.del[0]})`);
  // Validasi role di database: trigger menolak ADMIN untuk pengguna non-ADM (tidak bergantung frontend)
  if (process.env.DATABASE_URL) {
    const { Client } = require('pg'); const db = new Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
    let msg = ''; try { await db.query("UPDATE users SET role='admin' WHERE username='budi.santoso'"); } catch (e) { msg = e.message; }
    const adm = (await db.query("SELECT DISTINCT dept_id FROM users WHERE role='admin'")).rows.map(r => r.dept_id);
    await db.end();
    t(/hanya untuk/i.test(msg) && adm.length === 1 && adm[0] === 'DEP-05', `DB menolak role ADMIN untuk user non-ADM ("${msg}"); semua admin ber-dept DEP-05`);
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
