// Revisi 4: profil/logout responsif, badge status, tombol Back, form TKO, KPI, transisi tema, interaksi grafik report,
// filter departemen di registrasi.
const { B, OUT, t, watch, login } = require('./lib.cjs');
const VIEWS = [['android-390', 390, 844, true], ['tablet-820', 820, 1180, true], ['laptop-1440', 1440, 900, false], ['tv-1920', 1920, 1080, false]];

module.exports = async function ui4Suite(br, bag) {
  console.log('\n# Revisi 4 – UI responsif, role, tema & grafik');

  // ── Login TKO: form Username + Password, tombol Back ≥ 44px ──
  {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), p = await ctx.newPage();
    watch(p, 'ui4-login', bag);
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    const f = await p.evaluate(() => ({
      lbl: [...document.querySelectorAll('label')].map(l => l.textContent).join('|'),
      user: !!document.querySelector('input[autocomplete=username]'), pass: !!document.querySelector('input[autocomplete=current-password]'),
      prov: document.querySelectorAll('.au-sbtn').length,
    }));
    t(/Username TKO/.test(f.lbl) && f.user && f.pass && f.prov === 4, `Login TKO menampilkan form Username TKO + Password, 4 metode login tetap tersedia`);
    await p.screenshot({ path: `${OUT}/r4-login-tko-390.png` });
    await p.getByRole('button', { name: /Sign in with PISMART/ }).click(); await p.waitForSelector('.au-backlink');
    const bk = await p.locator('.au-backlink').evaluate(e => { const r = e.getBoundingClientRect(), s = e.querySelector('svg'); return { w: r.width, h: r.height, sw: s ? +getComputedStyle(s).strokeWidth.replace('px', '') || +s.getAttribute('stroke-width') : 0, iw: s ? s.getBoundingClientRect().width : 0, aria: e.getAttribute('aria-label') }; });
    t(bk.h >= 44 && bk.w >= 44 && bk.iw >= 20 && bk.sw >= 2.2 && bk.aria, `Tombol Back: area sentuh ${Math.round(bk.w)}×${Math.round(bk.h)}px, ikon ${Math.round(bk.iw)}px, stroke ${bk.sw}, aria-label "${bk.aria}"`);
    await p.locator('.au-backlink').focus(); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab');
    const ring = await p.locator('.au-backlink').evaluate(e => { const s = getComputedStyle(e); return s.outlineStyle !== 'none' || s.boxShadow !== 'none'; });
    t(ring, 'Tombol Back punya indikator fokus keyboard');
    await ctx.close();
  }

  // ── Profil & Logout di 4 ukuran layar; KPI dashboard ──
  for (const [name, w, h, touch] of VIEWS) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: touch }), p = await ctx.newPage();
    watch(p, 'ui4-' + name, bag);
    await login(p, 'rina.marlina', 'PISMART');
    await p.getByRole('button', { name: 'Profil' }).click(); await p.waitForSelector('.pop-out'); await p.waitForTimeout(250);
    const r = await p.evaluate(() => {
      const pop = document.querySelector('.pop').getBoundingClientRect(), b = document.querySelector('.pop-out'), br = b.getBoundingClientRect();
      const ic = b.querySelector('svg').getBoundingClientRect(), tx = b.querySelector('span').getBoundingClientRect();
      return { inView: pop.left >= 0 && pop.right <= innerWidth && pop.bottom <= innerHeight, h: br.height, sameRow: Math.abs((ic.top + ic.height / 2) - (tx.top + tx.height / 2)) < 4 && ic.right <= tx.left };
    });
    t(r.inView && r.h >= 44 && r.sameRow, `${name}: popup profil di dalam layar, Logout satu baris (ikon di kiri teks), tinggi ${Math.round(r.h)}px`);
    await p.screenshot({ path: `${OUT}/r4-profil-${name}.png` });
    await p.keyboard.press('Escape'); await p.mouse.click(5, h - 5).catch(() => null);
    if (name === 'android-390' || name === 'laptop-1440') {
      await p.goto(B + '/dashboard', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
      const k = await p.$$eval('.ik .v', e => e.map(x => parseFloat(getComputedStyle(x).fontSize)));
      t(k.length > 0 && Math.max(...k) <= 17, `${name}: angka Indikator Penting proporsional (${k.join('/')}px, sebelumnya lebih besar)`);
      await p.screenshot({ path: `${OUT}/r4-dashboard-${name}.png`, fullPage: true });
    }
    await ctx.close();
  }

  // ── Badge status handover (mobile prioritas): satu baris, bukan tombol ──
  {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), p = await ctx.newPage();
    watch(p, 'ui4-badge', bag);
    await login(p, 'eko.prabowo', 'PISMART');
    for (const href of ['/handover', '/tracking', '/dashboard']) {
      await p.goto(B + href, { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
      const bs = await p.$$eval('.b', e => e.filter(x => x.offsetParent).map(x => { const r = x.getBoundingClientRect(), s = getComputedStyle(x); return { t: x.textContent.trim(), h: r.height, lh: parseFloat(s.lineHeight) || 16, tag: x.tagName, role: x.getAttribute('role'), btn: !!x.closest('button,a'), cur: s.cursor }; }));
      const tall = bs.filter(b => b.h > 30), clicky = bs.filter(b => b.tag === 'BUTTON' || b.role === 'button' || (b.btn && b.cur === 'pointer' && false));
      t(bs.length > 0 && !tall.length && !clicky.length, `${href} (390px): ${bs.length} badge status satu baris (maks ${Math.round(Math.max(...bs.map(b => b.h)))}px), bukan tombol${tall.length ? ' — terlalu tinggi: ' + tall.map(b => b.t).join(', ') : ''}`);
      if (href === '/handover') await p.screenshot({ path: `${OUT}/r4-handover-badge-390.png`, fullPage: true });
    }
    await ctx.close();
  }

  // ── Tema: diagonal circular reveal dari pojok kiri bawah, preferensi tersimpan, reduced-motion dihormati ──
  for (const reduced of [false, true]) {
    const ctx = await br.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: reduced ? 'reduce' : 'no-preference' }), p = await ctx.newPage();
    watch(p, 'ui4-tema', bag);
    await login(p, 'rina.marlina', 'PISMART');
    const before = await p.evaluate(() => document.documentElement.dataset.theme || 'light');
    await p.getByRole('button', { name: 'Ganti Tema' }).click();
    await p.waitForTimeout(120);
    const mid = await p.evaluate(() => ({ vt: document.documentElement.classList.contains('vt-theme'),
      anim: document.getAnimations().map(a => { try { return JSON.stringify(a.effect.getKeyframes().map(k => k.clipPath)) + '|' + a.effect.pseudoElement; } catch { return ''; } }).filter(x => /circle/.test(x)) }));
    if (!reduced) await p.screenshot({ path: `${OUT}/r5-tema-reveal-tengah.png` });
    await p.waitForTimeout(900);
    const after = await p.evaluate(() => ({ th: document.documentElement.dataset.theme, vt: document.documentElement.classList.contains('vt-theme'), ls: localStorage.getItem('dots_theme') }));
    await p.reload({ waitUntil: 'networkidle' });
    const kept = await p.evaluate(() => document.documentElement.dataset.theme);
    if (!reduced) {
      const a = mid.anim[0] || '', okDir = /circle\(0px at 0px 860px\)/.test(a) && /circle\(\d+px at 0px 860px\)/.test(a) && /view-transition-new\(root\)/.test(a);
      t(mid.vt && okDir && !after.vt && after.th !== before && after.ls === after.th && kept === after.th, `Ganti tema: circular reveal dari pojok kiri bawah (${a.slice(0, 70)}…), tema "${after.th}" tersimpan & tetap setelah reload`);
    } else t(!mid.vt && !mid.anim.length && after.th !== before, 'prefers-reduced-motion: tema berganti langsung tanpa animasi');
    await p.evaluate(() => { localStorage.setItem('dots_theme', 'light'); });
    await ctx.close();
  }

  // ── Grafik report: hover (desktop) & ketuk (sentuh) ──
  for (const [name, w, h, touch] of [['desktop', 1366, 900, false], ['android', 390, 844, true]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }), p = await ctx.newPage();
    watch(p, 'ui4-report-' + name, bag);
    await login(p, 'rina.marlina', 'PISMART');
    await p.goto(B + '/report', { waitUntil: 'networkidle' }); await p.waitForSelector('.jbs .jb');
    const sel = await p.$$eval('.jbs .jb', e => e.findIndex(x => +x.querySelector('.jh b').textContent > 0));
    const jb = p.locator('.jbs .jb').nth(Math.max(0, sel));
    if (touch) await jb.tap(); else await jb.hover();
    await p.waitForTimeout(250);
    const bar = await p.evaluate(() => ({ on: document.querySelectorAll('.jb.on').length, dim: document.querySelectorAll('.jb.dim').length, tip: document.querySelector('.jtip')?.textContent || '', n: document.querySelector('.jb.on .jh b')?.textContent }));
    t(bar.on === 1 && bar.dim >= 1 && bar.tip.startsWith(bar.n + ' dokumen'), `Report ${name}: ${touch ? 'ketuk' : 'hover'} batang jenis → sorot + tooltip "${bar.tip}"`);
    // titik di atas busur pertama (busur mulai jam 12, searah jarum jam) – bukan di tengah lubang donut
    const arc = p.locator('.dn-arc').first(); await p.locator('.dn').scrollIntoViewIfNeeded(); await p.waitForTimeout(200); const bb = await arc.boundingBox();
    const pt = { x: bb.x + bb.width / 2 + 6, y: bb.y + 3 };
    if (touch) await p.touchscreen.tap(pt.x, pt.y); else await p.mouse.move(pt.x, pt.y);
    await p.waitForTimeout(250);
    const dn = await p.evaluate(() => {
      const a = document.querySelector('.dn-arc.on'), lab = a?.getAttribute('aria-label') || '', txt = [...document.querySelectorAll('.dn svg text')].map(x => x.textContent);
      return { lab, txt, dimLegend: document.querySelectorAll('.dnl li.dim').length };
    });
    const val = (dn.lab.match(/: (\d+) /) || [])[1];
    t(dn.lab && dn.txt[0] === val && /%$/.test(dn.txt[1]) && dn.dimLegend >= 1, `Report ${name}: ${touch ? 'ketuk' : 'hover'} donut → tengah menampilkan ${dn.txt.join(' · ')} (data asli: ${dn.lab})`);
    await p.screenshot({ path: `${OUT}/r4-report-${name}.png` });
    await ctx.close();
  }

  // ── Registrasi: Departemen Tujuan searchable + filter penerima ──
  {
    const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } }), p = await ctx.newPage();
    watch(p, 'ui4-reg', bag);
    await login(p, 'rina.marlina', 'PISMART');
    await p.goto(B + '/registration', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Tambah Dokumen' }).click(); await p.waitForSelector('#dpt');
    await p.locator('#dpt').click(); await p.keyboard.type('tata kelola');
    const opts = await p.$$eval('.dpk .cbl li[role=option]', e => e.map(x => x.textContent));
    t(opts.length === 1 && /Fungsional Tata Kelola & Kepatuhan \(TKK\)/.test(opts[0]), `Departemen Tujuan bisa dicari ("tata kelola" → ${opts[0]})`);
    await p.keyboard.press('Enter');
    await p.locator('#pnr').click(); await p.waitForTimeout(200);
    const pn = await p.$$eval('#pnr ~ .cbl li, .cb:has(#pnr) .cbl li', e => e.map(x => x.textContent));
    t(pn.length >= 1 && pn.every(x => /TKK|Tata Kelola/.test(x)), `Penerima terfilter sesuai departemen (${pn.length} karyawan: ${pn.join('; ').slice(0, 80)})`);
    await p.screenshot({ path: `${OUT}/r4-registrasi-departemen.png` });
    await ctx.close();
  }
};
