const { B, t, watch, login } = require('./lib.cjs');
const PAGES = ['/dashboard', '/registration', '/tracking', '/handover', '/history', '/report', '/master/jenis', '/master/kurir', '/notifikasi'];
module.exports = async function crawlSuite(br, bag) {
  console.log('\n# Konsol bersih di semua halaman (3 peran)');
  for (const [u, prov] of [['rina.marlina', 'PISMART'], ['eko.prabowo', 'DOF'], ['agus.prasetyo', 'DEMPLON'], ['maya.putri', '']]) {
    const ctx = await br.newContext({ viewport: { width: 1366, height: 860 } }), p = await ctx.newPage(); const mine = [];
    watch(p, 'crawl-' + u, mine);
    await ctx.exposeFunction('__csp', v => mine.push(`[${u}] CSP: ${v}`));
    await ctx.addInitScript(() => document.addEventListener('securitypolicyviolation', e => window.__csp(e.violatedDirective + ' ' + e.blockedURI)));
    await login(p, u, prov);
    for (const path of PAGES) { await p.goto(B + path); await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(500); }
    for (const a of await p.locator('aside a').all()) { await a.click().catch(() => {}); await p.waitForTimeout(300); }
    t(mine.length === 0, `${u}: 0 error/warning konsol, 0 CSP, 0 hidrasi, 0 HTTP 5xx di ${PAGES.length} halaman + navigasi sidebar`, mine.join(' | '));
    bag.push(...mine); await ctx.close();
  }
};
