// Revisi 5 (final): dropdown di semua halaman & perangkat (terang/gelap), combobox tidak keluar layar,
// tombol Logout (efek tekan + sesi benar-benar berakhir), login akun dummy dari berbagai departemen,
// tidak ada data sensitif di respons, tidak ada horizontal overflow.
const { B, OUT, t, watch, readCode, typeCode } = require('./lib.cjs');

const VIEWS = [['hp-360', 360, 740, true], ['android-390', 390, 844, true], ['tablet-820', 820, 1180, true], ['laptop-1440', 1440, 900, false]];
const PAGES = ['/dashboard', '/registration', '/tracking', '/handover', '/history', '/report', '/master/kurir'];

async function loginForm(p, user, tipe, prov) {
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  if (tipe === 'TKNO') { await p.getByRole('radio', { name: 'TKNO' }).click(); await p.waitForSelector('.au-tk'); }
  if (prov) { await p.getByRole('button', { name: new RegExp('Sign in with ' + prov) }).click(); await p.waitForSelector('.au-ph'); }
  await p.fill('input[autocomplete=username]', user); await p.fill('input[autocomplete=current-password]', 'demo123');
  await p.getByRole('button', { name: /^Sign in$/i }).click();
  await typeCode(p, await readCode(p));
  await p.waitForURL('**/dashboard', { timeout: 15000 });
}

module.exports = async function final5Suite(br, bag) {
  console.log('\n# Revisi 5 – dropdown, logout, akun per departemen, overflow');

  // ── 1. Semua dropdown di semua halaman, 4 ukuran layar, terang & gelap ──
  for (const [name, w, h, touch] of VIEWS) for (const theme of (name === 'android-390' || name === 'laptop-1440') ? ['light', 'dark'] : ['light']) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch && w < 800 }), p = await ctx.newPage();
    watch(p, `final5-dd-${name}-${theme}`, bag);
    await ctx.addInitScript(th => { try { localStorage.setItem('dots_theme', th); } catch { /* */ } }, theme);
    await loginForm(p, 'rina.marlina', 'TKO');
    const bad = [], over = []; let n = 0;
    for (const href of PAGES) {
      await p.goto(B + href, { waitUntil: 'networkidle' }); await p.waitForTimeout(250);
      if (href === '/registration') { await p.getByRole('button', { name: 'Tambah Dokumen' }).click(); await p.waitForSelector('#dpt'); }
      const r = await p.evaluate(() => {
        const out = [];
        document.querySelectorAll('select').forEach(s => {
          if (!s.offsetParent) return;
          const b = s.getBoundingClientRect(), cs = getComputedStyle(s), op = s.options[0] ? getComputedStyle(s.options[0]) : null;
          const card = getComputedStyle(document.documentElement).getPropertyValue('--card').trim();
          out.push({ l: s.getAttribute('aria-label') || s.options[0]?.text || '?', x0: b.left, x1: b.right, hgt: b.height, fs: parseFloat(cs.fontSize),
            clip: s.scrollWidth > s.clientWidth + 40, opBg: op?.backgroundColor, card });
        });
        return { sel: out, sw: document.scrollingElement.scrollWidth, iw: innerWidth };
      });
      for (const s of r.sel) {
        n++;
        const errs = [];
        if (s.x0 < -1 || s.x1 > r.iw + 1) errs.push('keluar layar');
        if (touch && s.hgt < 44) errs.push('tinggi ' + Math.round(s.hgt) + 'px');
        if (touch && w <= 800 && s.fs < 16) errs.push('font ' + s.fs + 'px (iOS zoom)');
        if (errs.length) bad.push(`${href} "${s.l}": ${errs.join(', ')}`);
      }
      if (r.sw > r.iw + 1) over.push(`${href} (${r.sw}>${r.iw})`);
      if (href === '/registration' && theme === 'dark' && name === 'android-390') await p.screenshot({ path: `${OUT}/r5-dropdown-registrasi-dark-390.png` });
    }
    t(n > 0 && !bad.length, `${name} ${theme}: ${n} dropdown di ${PAGES.length} halaman di dalam layar${touch ? ', ≥44px, font ≥16px (HP)' : ''}${bad.length ? ' — ' + bad.slice(0, 4).join('; ') : ''}`);
    t(!over.length, `${name} ${theme}: tanpa horizontal overflow${over.length ? ' — ' + over.join(', ') : ''}`);
    if (theme === 'dark') {
      await p.goto(B + '/tracking', { waitUntil: 'networkidle' });
      const opt = await p.evaluate(() => { const s = [...document.querySelectorAll('select')].find(x => x.offsetParent); return s ? [getComputedStyle(s.options[0]).backgroundColor, getComputedStyle(s).colorScheme] : []; });
      t(opt.length && opt[0] !== 'rgb(255, 255, 255)' && /dark/.test(opt[1] || ''), `${name} dark: daftar opsi dropdown ikut tema gelap (latar ${opt[0]}, color-scheme ${opt[1]})`);
    }
    await ctx.close();
  }

  // ── 2. Combobox (Departemen Tujuan & Penerima): tidak terpotong, membuka ke atas bila ruang bawah sempit ──
  for (const [name, w, h, touch] of [['android-390', 390, 844, true], ['laptop-1440', 1440, 900, false]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }), p = await ctx.newPage();
    watch(p, 'final5-cb-' + name, bag);
    await loginForm(p, 'rina.marlina', 'TKO');
    await p.goto(B + '/registration', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Tambah Dokumen' }).click(); await p.waitForSelector('#dpt');
    const res = [];
    for (const [sel, where] of [['#dpt', 'bawah'], ['#dpt', 'atas'], ['#pnr', 'bawah']]) {
      // letakkan input di dekat tepi bawah layar (ruang bawah sempit) atau dekat atas (ruang bawah lega)
      await p.evaluate(({ sel, where }) => { const e = document.querySelector(sel); const r = e.getBoundingClientRect(); window.scrollBy(0, where === 'bawah' ? r.bottom - (innerHeight - 70) : r.top - 90); }, { sel, where });
      await p.waitForTimeout(150);
      await p.locator(sel).focus(); await p.waitForTimeout(250);
      const g = await p.evaluate(sel => {
        const inp = document.querySelector(sel), ir = inp.getBoundingClientRect(), l = inp.closest('.cb').querySelector('.cbl'); if (!l) return null;
        const r = l.getBoundingClientRect(), it = l.querySelector('li[role=option]')?.getBoundingClientRect();
        const below = innerHeight - ir.bottom - 12, above = ir.top - (document.querySelector('.nav')?.getBoundingClientRect().bottom || 0) - 12;
        return { up: l.classList.contains('up'), wantUp: below < 200 && above > below, top: r.top, bot: r.bottom, ih: innerHeight, n: l.querySelectorAll('li[role=option]').length, li: it ? it.height : 0 };
      }, sel);
      if (sel === '#dpt' && where === 'bawah' && touch) await p.screenshot({ path: `${OUT}/r5-combobox-ke-atas-390.png` });
      await p.keyboard.press('Escape'); await p.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => null);
      res.push([sel, where, g]);
    }
    const ok = res.every(([, where, g]) => g && g.top >= 0 && g.bot <= g.ih + 1 && g.up === g.wantUp && (where === 'atas' ? !g.up : true) && (!touch || g.li >= 44));
    t(ok, `${name}: daftar combobox selalu di dalam layar; membuka ke atas bila ruang bawah < 200px, selain itu ke bawah${touch ? ', opsi ≥44px' : ''} (${res.map(([s, wh, g]) => `${s}/${wh}:${g ? (g.up ? 'atas' : 'bawah') + ' ' + Math.round(g.top) + '–' + Math.round(g.bot) : 'tidak muncul'}`).join(', ')})`);
    // keyboard: panah + Enter memilih departemen
    await p.evaluate(() => window.scrollTo(0, 0)); await p.locator('#dpt').focus(); await p.keyboard.type('keuangan'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
    const v = await p.inputValue('#dpt');
    t(/Keuangan/.test(v), `${name}: combobox departemen bisa dipakai dengan keyboard (terpilih "${v}")`);
    await ctx.close();
  }

  // ── 3. Logout: efek tekan, sesi dihapus, halaman terproteksi & tombol Back tidak bisa dipakai lagi ──
  for (const [name, w, h, touch] of [['android-390', 390, 844, true], ['laptop-1440', 1440, 900, false]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }), p = await ctx.newPage();
    watch(p, 'final5-logout-' + name, bag);
    await loginForm(p, 'eko.prabowo', 'TKO');
    await p.goto(B + '/handover', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Profil' }).click(); await p.waitForSelector('.pop-out');
    const lo = p.locator('.pop-out'), bb = await lo.boundingBox();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.waitForTimeout(160);
    const pressed = await lo.evaluate(e => { const s = getComputedStyle(e); return { tf: s.transform, bg: s.backgroundColor, col: s.color }; });
    await p.mouse.up(); await p.waitForURL('**/login', { timeout: 10000 });
    const cookies = (await ctx.cookies()).map(c => c.name);
    await p.goBack().catch(() => null); await p.waitForTimeout(800);
    const afterBack = new URL(p.url()).pathname;
    const dash = await p.goto(B + '/dashboard', { waitUntil: 'networkidle' }); const dashUrl = new URL(p.url()).pathname;
    const api = await p.request.get(B + '/api/state');
    t(/matrix\(0\.97/.test(pressed.tf) && pressed.bg !== 'rgba(0, 0, 0, 0)', `${name}: Logout punya efek tekan (${pressed.tf}, latar ${pressed.bg})`);
    t(!cookies.some(c => /session|dots/i.test(c)) && afterBack === '/login' && dashUrl === '/login' && api.status() === 401,
      `${name}: setelah Logout cookie sesi terhapus [${cookies.join(',') || 'kosong'}], Back tetap di ${afterBack}, /dashboard → ${dashUrl}, API ${api.status()}`);
    void dash;
    await ctx.close();
  }

  // ── 4. Login akun dummy dari berbagai departemen (TKO form, TKO provider, TKNO) + data sensitif ──
  const ACC = [['andi.saputra', 'TKO', null, 'User · Penerima', 'DPM'], ['reza.pahlevi', 'TKO', 'DOF', 'User · Penerima', 'DPM'],
    ['wulan.safitri', 'TKNO', null, 'User · Penerima', 'DPP'], ['fauzan.akbar', 'TKNO', null, 'User · Penerima', 'KLH'],
    ['citra.maharani', 'TKO', null, 'User · Penerima', 'KEU'], ['yusuf.hidayat', 'TKNO', null, 'Admin', 'ADM'],
    ['fajar.nugroho', 'TKNO', null, 'User · Kurir', 'JPP'], ['hadi.kusnadi', 'TKNO', null, 'User · Penerima', 'TKK']];
  const ctx = await br.newContext({ viewport: { width: 1280, height: 860 } });
  const res = [];
  for (const [user, tipe, prov, role, kode] of ACC) {
    const p = await ctx.newPage(); watch(p, 'final5-akun', bag);
    try {
      await loginForm(p, user, tipe, prov);
      await p.getByRole('button', { name: 'Profil' }).click(); await p.waitForSelector('.pop-kv');
      const pop = await p.locator('.pop').textContent();
      const st = await (await p.request.get(B + '/api/state')).text();
      const leak = /password_hash|\$2[aby]\$|demo123|AUTH_SECRET|DATABASE_URL/.test(st);
      const others = JSON.parse(st).employees?.length || 0;
      const blocked = role === 'Admin' ? true : !(await p.goto(B + '/registration', { waitUntil: 'networkidle' }).then(() => p.url().includes('/registration')));
      res.push([user, pop.includes(role) && pop.includes(`(${kode})`) && !leak && blocked && (role === 'Admin' || others === 0)]);
      await p.request.post(B + '/api/auth/logout');
    } catch (e) { res.push([user, false, e.message.slice(0, 80)]); }
    await p.close();
  }
  const okA = res.filter(r => r[1]).length;
  t(okA === ACC.length, `Login ${okA}/${ACC.length} akun dummy dari ${new Set(ACC.map(a => a[4])).size} departemen (TKO form, TKO via DOF, TKNO): profil menampilkan peran & departemen dari DB, tanpa hash/secret di respons, non-admin tidak bisa ke Registrasi${okA < ACC.length ? ' — gagal: ' + res.filter(r => !r[1]).map(r => r[0] + (r[2] ? ' ' + r[2] : '')).join(', ') : ''}`);
  await ctx.close();
};
