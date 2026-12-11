/* Uji browser (Playwright) terhadap build produksi di http://localhost:3100 dengan data seed + SHOW_DEMO_LOGIN=true.
   Admin butuh >3 dokumen terlambat agar tombol "Lihat semua" muncul. Butuh ±2 menit (menunggu rotasi 60 detik). */
const { chromium } = require('playwright');
const B = 'http://localhost:3100', OUT = process.argv[2];
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' -> ' + i)); if (!c) fails++; };
const watch = (page, bag) => {
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') bag.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => bag.push('pageerror: ' + e.message));
};
async function login(page, user, tipe = 'TKO') {
  await page.goto(B + '/login');
  if (tipe === 'TKNO') await page.getByRole('radio', { name: /TKNO/ }).click();
  await page.fill('input[autocomplete=username]', user);
  await page.fill('input[autocomplete=current-password]', 'demo123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForSelector('.vbar-code b:not(:empty)');
  await page.waitForFunction(() => !document.querySelector('.vbar-code').textContent.includes('•'));
}
const readCode = page => page.$eval('.vbar-code', el => [...el.querySelectorAll('b')].map(b => b.textContent).join(''));
const typeCode = async (page, c) => { await page.locator('.au-otp .ob').first().click(); await page.keyboard.type(c, { delay: 60 }); };

(async () => {
  const br = await chromium.launch();
  // 1) Login page screenshots at 3 sizes
  for (const [n, w, h] of [['desktop', 1440, 900], ['tablet', 820, 1180], ['mobile', 390, 844]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }), p = await ctx.newPage(), bag = [];
    watch(p, bag);
    await p.goto(B + '/login'); await p.waitForSelector('.au-card');
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`login ${n}: no horizontal overflow`, ov <= 0, ov);
    await p.screenshot({ path: `${OUT}/login-${n}.png`, fullPage: true });
    await login(p, 'agus.prasetyo');
    const vb = await p.$eval('.vbar', e => e.getBoundingClientRect().toJSON()), card = await p.$eval('.au-card', e => e.getBoundingClientRect().toJSON()),
      otp = await p.$eval('.au-otp', e => e.getBoundingClientRect().toJSON());
    ok(`verify ${n}: pop-up bar does not overlap the card/inputs`, vb.bottom <= card.top + 0.5 && vb.bottom <= otp.top, JSON.stringify({ vb: vb.bottom, card: card.top }));
    const ov2 = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`verify ${n}: no horizontal overflow`, ov2 <= 0, ov2);
    await p.screenshot({ path: `${OUT}/verify-${n}.png`, fullPage: true });
    ok(`${n}: no console errors/warnings`, bag.length === 0, bag.join(' | '));
    await ctx.close();
  }
  // 2) Full flow + 60s rotation (real time)
  {
    const ctx = await br.newContext({ viewport: { width: 1280, height: 860 } }), p = await ctx.newPage(), bag = [], csp = [];
    watch(p, bag);
    await p.exposeFunction('__csp', v => csp.push(v));
    await p.addInitScript(() => document.addEventListener('securitypolicyviolation', e => window.__csp(e.violatedDirective + ' ' + e.blockedURI)));
    await login(p, 'agus.prasetyo');
    const c1 = await readCode(p);
    ok('code shown in pop-up: 6 digits', /^\d{6}$/.test(c1), c1);
    const cdA = +(await p.textContent('.vbar-cd span'));
    await p.waitForTimeout(2200);
    const cdB = +(await p.textContent('.vbar-cd span'));
    ok('countdown ticks down', cdB < cdA && cdA <= 60, cdA + '->' + cdB);
    const t0 = Date.now();
    await p.waitForFunction(c => { const t = [...document.querySelectorAll('.vbar-code b')].map(b => b.textContent).join(''); return /^\d{6}$/.test(t) && t !== c; }, c1, { timeout: 75000 });
    const c2 = await readCode(p), waited = (Date.now() - t0) / 1000;
    ok('code rotates automatically without reload (~60s)', c2 !== c1, `${c1}->${c2} after ${waited.toFixed(1)}s (+2.2s earlier)`);
    ok('countdown restarted near 60', +(await p.textContent('.vbar-cd span')) >= 57);
    await p.screenshot({ path: `${OUT}/verify-rotated.png` });
    await typeCode(p, c1);
    await p.waitForSelector('.au-err');
    const e1 = await p.textContent('.au-err');
    ok('old (expired) code rejected by server', /kedaluwarsa/i.test(e1), e1);
    await p.screenshot({ path: `${OUT}/verify-old-code-rejected.png` });
    await typeCode(p, await readCode(p));
    await p.waitForURL('**/dashboard', { timeout: 15000 });
    ok('current code -> dashboard', p.url().endsWith('/dashboard'));
    await p.waitForTimeout(1500);
    ok('no CSP violations during login flow', csp.length === 0, csp.join(' | '));
    ok('no console errors in flow (except the intended 401 for the expired code)', bag.filter(x => !/401/.test(x)).length === 0, bag.join(' | '));
    await ctx.close();
  }
  // 3) Dashboard layout (admin) at several widths
  for (const [w, h] of [[1440, 900], [1024, 768], [820, 1180], [390, 844], [360, 740]]) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w <= 820 ? 2 : 1 }), p = await ctx.newPage(), bag = [], csp = [];
    watch(p, bag);
    await p.exposeFunction('__csp', v => csp.push(v));
    await p.addInitScript(() => document.addEventListener('securitypolicyviolation', e => window.__csp(e.violatedDirective + ' ' + e.blockedURI)));
    await login(p, 'rina.marlina');
    await typeCode(p, await readCode(p));
    await p.waitForURL('**/dashboard'); await p.waitForSelector('.card.todo .card-ft .btn');
    await p.waitForTimeout(800);
    const r = await p.evaluate(() => {
      const box = e => e.getBoundingClientRect();
      const todo = document.querySelector('.card.todo'), btn = todo.querySelector('.card-ft .btn');
      const feedBtn = [...document.querySelectorAll('.card button')].find(b => /Lihat semua riwayat/.test(b.textContent));
      const feed = feedBtn.closest('.card');
      const a = box(btn), c = box(todo), f = box(feed), fb = box(feedBtn);
      const inside = a.left >= c.left - .5 && a.right <= c.right + .5 && a.top >= c.top - .5 && a.bottom <= c.bottom + .5;
      const inter = (x, y) => !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top);
      return { inside, text: btn.textContent, overlapFeedCard: inter(c, f), overlapFeedBtn: inter(a, fb), gap: f.top - c.bottom,
        overflow: document.documentElement.scrollWidth - window.innerWidth, y: c.top + window.scrollY };
    });
    ok(`dashboard ${w}px: "${r.text}" fully inside its card`, r.inside);
    ok(`dashboard ${w}px: card does not overlap "Aktivitas Terbaru" card (gap ${r.gap.toFixed(0)}px)`, !r.overlapFeedCard && r.gap > 0);
    ok(`dashboard ${w}px: no collision with "Lihat semua riwayat"`, !r.overlapFeedBtn);
    ok(`dashboard ${w}px: no horizontal overflow`, r.overflow <= 0, r.overflow);
    ok(`dashboard ${w}px: no CSP violations / console errors`, !csp.length && !bag.length, csp.concat(bag).join(' | '));
    await p.evaluate(y => window.scrollTo(0, y - 80), r.y);
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${OUT}/dashboard-${w}.png` });
    await ctx.close();
  }
  await br.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
