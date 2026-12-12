const { B, OUT, t, watch, readCode, typeCode } = require('./lib.cjs');
module.exports = async function loginSuite(br, bag) {
  console.log('\n# Login, penyedia, dan pop-up nomor verifikasi');
  for (const [n, w, h] of [['desktop', 1440, 900], ['tablet', 820, 1180], ['mobile', 390, 844]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage();
    watch(p, 'login-' + n, bag, /status of 40[01]/);
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    const sub = (await p.textContent('.au-sub')).trim();
    t(sub.split(/[.!?](\s|$)/).filter(s => s && s.trim()).length <= 2 && /PT Pupuk Kujang/.test(sub), `${n}: deskripsi login ≤2 kalimat & menyebut PT Pupuk Kujang ("${sub}")`);
    t(await p.getByRole('radio', { name: 'TKO' }).getAttribute('aria-checked') === 'true' && await p.getByRole('radio', { name: 'TKNO' }).count() === 1, `${n}: pilihan tipe akun TKO & TKNO tampil (TKO default)`);
    t(await p.locator('.au-sbtn').count() === 4, `${n}: TKO → 4 tombol "Sign in with …"`);
    const box = await p.evaluate(() => { const a = document.querySelector('.au-brand').getBoundingClientRect(), c = document.querySelector('.au-card').getBoundingClientRect();
      return { top: a.top, bottom: c.bottom, l: c.left, r: c.right, sw: document.documentElement.scrollWidth, vh: innerHeight, vw: innerWidth }; });
    const fits = box.bottom - box.top < box.vh - 32, mid = (box.top + box.bottom) / 2;
    t(!fits || Math.abs(mid - box.vh / 2) <= 24, `${n}: login di tengah vertikal (selisih ${Math.round(mid - box.vh / 2)}px${fits ? '' : ', konten lebih tinggi dari layar'})`);
    t(Math.abs((box.l + box.r) / 2 - box.vw / 2) <= 2 && box.sw <= box.vw, `${n}: login di tengah horizontal, tanpa scroll horizontal`);
    const card = await p.$eval('.au-card', e => e.getBoundingClientRect().width);
    t(card <= 422, `${n}: lebar kartu ringkas (${Math.round(card)}px ≤ 420)`);
    await p.screenshot({ path: `${OUT}/login-tko-${n}.png`, fullPage: true });
    await p.getByRole('radio', { name: 'TKNO' }).click(); await p.waitForSelector('.au-tk');
    t(await p.locator('.au-sbtn').count() === 0 && /Username TKNO/.test(await p.textContent('.au-card')) && /Tenaga Kerja Non-Organik/.test(await p.textContent('.au-tk')), `${n}: TKNO → info non-organik + form Username TKNO`);
    t(await p.$eval('.au-btn', e => e.getBoundingClientRect().height) >= 44, `${n}: tombol Sign In ≥44px (mudah disentuh)`);
    await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/login-tkno-${n}.png`, fullPage: true });
    await p.getByRole('radio', { name: 'TKO' }).click(); await p.waitForSelector('.au-sbtn');
    if (n === 'desktop') {
      for (const prov of ['ESS/MSS/SAP', 'PISMART/Identik', 'DOF', 'DEMPLON']) {
        await p.getByRole('button', { name: new RegExp('Sign in with ' + prov.replace(/\//g, '.')) }).click(); await p.waitForSelector('.au-ph');
        const head = await p.textContent('.au-ph');
        t(head.includes(prov) && await p.locator('.au-info').count() === 1 && await p.locator('.au-backlink').count() === 1, `layar penyedia ${prov}: judul, info, tombol Back`);
        if (prov === 'PISMART/Identik') {
          await p.screenshot({ path: `${OUT}/provider-pismart-desktop.png`, fullPage: true });
          await p.fill('input[autocomplete=username]', 'budi.santoso'); await p.fill('input[autocomplete=current-password]', 'demo123');
          await p.getByRole('button', { name: 'Sign in', exact: true }).click(); await p.waitForSelector('.au-err');
          t(/terdaftar sebagai TKNO/i.test(await p.textContent('.au-err')), 'akun TKNO ditolak di layar penyedia (bukan simulasi: dicek server)');
          await p.fill('input[autocomplete=current-password]', 'salah'); await p.fill('input[autocomplete=username]', 'rina.marlina');
          await p.getByRole('button', { name: 'Sign in', exact: true }).click(); await p.waitForTimeout(600);
          t(/salah|tidak/i.test(await p.textContent('.au-err')), 'password salah ditolak server');
        }
        await p.locator('.au-backlink').click(); await p.waitForSelector('.au-sbtn');
      }
      await p.getByRole('radio', { name: 'TKNO' }).click(); await p.waitForSelector('.au-tk');
      await p.fill('input[autocomplete=username]', 'rina.marlina'); await p.fill('input[autocomplete=current-password]', 'demo123');
      await p.getByRole('button', { name: 'Sign In', exact: true }).click(); await p.waitForSelector('.au-err');
      t(/terdaftar sebagai TKO/i.test(await p.textContent('.au-err')), 'akun TKO di form TKNO ditolak server & diarahkan ke tipe TKO');
    }
    // Verifikasi
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: /Sign in with PISMART/ }).click(); await p.waitForSelector('.au-ph');
    await p.fill('input[autocomplete=username]', n === 'mobile' ? 'agus.prasetyo' : n === 'tablet' ? 'dewi.lestari' : 'rina.marlina'); await p.fill('input[autocomplete=current-password]', 'demo123');
    await p.getByRole('button', { name: 'Sign in', exact: true }).click();
    const c1 = await readCode(p);
    t(/^\d{6}$/.test(c1), `${n}: nomor verifikasi 6 digit tampil di pop-up`);
    const vs = await p.textContent('.au-card .au-sub');
    t(!/\d{3,}|•/.test(vs) && /untuk akun [a-z.]+/.test(vs), `${n}: layar verifikasi tidak menampilkan nomor telepon ("${vs.trim()}")`);
    const vb = await p.evaluate(() => { const a = document.querySelector('.au-brand').getBoundingClientRect(), c = document.querySelector('.au-card').getBoundingClientRect(); return { m: (a.top + c.bottom) / 2, h: c.bottom - a.top, vh: innerHeight, sw: document.documentElement.scrollWidth, vw: innerWidth }; });
    t((vb.h > vb.vh - 32 || Math.abs(vb.m - vb.vh / 2) <= 24) && vb.sw <= vb.vw, `${n}: layar verifikasi di tengah & tanpa scroll horizontal`);
    const pill = await p.$eval('.vpill', e => e.getBoundingClientRect().toJSON()), cr = await p.$eval('.au-card', e => e.getBoundingClientRect().toJSON());
    t(pill.bottom <= cr.top + 1 && pill.right <= w && pill.left >= 0, `${n}: pop-up tidak menutupi form & di dalam layar`);
    t(await p.$eval('.vpill', e => getComputedStyle(e).borderRadius) === '999px', `${n}: pop-up berbentuk pill`);
    await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/verify-${n}.png`, fullPage: true });
    if (n === 'desktop') {
      const a = +(await p.textContent('.vp-cd .mono')); await p.waitForTimeout(2100); const b = +(await p.textContent('.vp-cd .mono'));
      t(b < a, `hitung mundur berjalan (${a}s → ${b}s)`);
      await p.waitForFunction(c => { const k = document.querySelector('.vp-code [aria-hidden]'); return k && k.textContent.replace(/\D/g, '').length === 6 && k.textContent.replace(/\D/g, '') !== c; }, c1, { timeout: 75000 });
      const c2 = await readCode(p);
      await p.waitForTimeout(400); // app mengosongkan kotak & memfokus ulang 50 ms setelah nomor berganti
      t(c2 !== c1, `nomor berganti otomatis tanpa reload (${c1} → ${c2})`);
      await typeCode(p, c1); await p.waitForSelector('.au-err');
      t(/kedaluwarsa|berganti/i.test(await p.textContent('.au-err')), 'nomor lama ditolak server');
      for (let i = 0; i < 6; i++) await p.keyboard.press('Backspace');
      const c3 = await readCode(p); await typeCode(p, c3);
      await p.waitForURL('**/dashboard', { timeout: 15000 });
      t(true, 'nomor yang berlaku → masuk dashboard');
    }
    await ctx.close();
  }
};
