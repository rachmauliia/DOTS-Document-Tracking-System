// Utilitas bersama untuk uji E2E (Playwright). Jalankan server dulu: npm run build && npm start
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const B = process.env.BASE_URL || 'http://localhost:3000';
const OUT = process.env.SHOTS || path.join(__dirname, '..', '..', 'test-screenshots', 'e2e');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const t = (cond, msg, extra) => { results.push({ ok: !!cond, msg }); console.log((cond ? '  PASS ' : '  FAIL ') + msg + (extra && !cond ? ' → ' + extra : '')); return !!cond; };

/** Kumpulkan error/warning konsol, error halaman, pelanggaran CSP, dan HTTP 5xx. allow: regex yang sengaja diizinkan. */
function watch(p, tag, bag, allow) {
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !(allow && allow.test(m.text()))) bag.push(`[${tag}] ${m.type()}: ${m.text().slice(0, 240)}`); });
  p.on('pageerror', e => bag.push(`[${tag}] pageerror: ${e.message.slice(0, 240)}`));
  p.on('response', r => { if (r.status() >= 500) bag.push(`[${tag}] HTTP ${r.status()} ${r.url()}`); });
}

async function readCode(p) {
  await p.waitForFunction(() => { const k = document.querySelector('.vp-code [aria-hidden]'); return k && /^\d{3} \d{3}$/.test(k.textContent.trim()); }, null, { timeout: 20000 });
  return (await p.textContent('.vp-code [aria-hidden]')).replace(/\D/g, '');
}
async function typeCode(p, c) { await p.locator('.au-otp .ob').first().click(); await p.keyboard.type(c, { delay: 40 }); }

/** Login lewat UI. prov: teks tombol penyedia (mis. 'PISMART') untuk akun TKO, kosong untuk TKNO. */
async function login(p, user, prov, pass = 'demo123') {
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  if (prov) { await p.getByRole('button', { name: new RegExp('Sign in with ' + prov) }).click(); await p.waitForSelector('.au-ph'); }
  else { await p.getByRole('radio', { name: 'TKNO' }).click(); await p.waitForSelector('.au-tk'); }
  await p.fill('input[autocomplete=username]', user); await p.fill('input[autocomplete=current-password]', pass);
  await p.getByRole('button', { name: /^Sign in$/i }).click();
  const c = await readCode(p);
  await typeCode(p, c);
  await p.waitForURL('**/dashboard', { timeout: 15000 });
}
module.exports = { chromium, B, OUT, t, results, watch, readCode, typeCode, login, path };
