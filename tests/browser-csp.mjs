/**
 * Real-browser check (Chromium via Playwright) against the production build started by run-e2e.sh:
 *  - full UI login: password -> Telegram linking step -> (bot simulated via webhook) -> OTP -> dashboard
 *  - collects CSP violations (securitypolicyviolation events + console), page errors and React hydration errors
 *  - visits every page of the admin role and opens the Telegram settings modal
 */
import { createRequire } from 'node:module';
import pg from 'pg';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = 'http://localhost:3100', TG = 'http://127.0.0.1:54322';
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
let upd = 900000, fails = 0;
const check = (n, c, i = '') => { console.log((c ? '  PASS ' : '  FAIL ') + n + (c ? '' : ' → ' + i)); if (!c) fails++; };
const tg = (m) => fetch(BASE + '/api/telegram/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': process.env.TELEGRAM_WEBHOOK_SECRET }, body: JSON.stringify({ update_id: ++upd, message: { message_id: upd, date: 1, ...m } }) });
const lastOtp = async (chat) => { const c = (await (await fetch(TG + '/__calls')).json()).filter(x => x.method === 'sendMessage' && String(x.body.chat_id) === String(chat)).at(-1); return /<code>(\d{6})<\/code>/.exec(c?.body?.text || '')?.[1]; };

(async () => {
  await db.query("UPDATE users SET hp='+6281200000009' WHERE id='hendra'");
  await db.query('DELETE FROM rate_limits');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ deviceScaleFactor: 1 });
  const issues = [];
  await ctx.addInitScript(() => document.addEventListener('securitypolicyviolation', e => console.error('CSP-VIOLATION ' + e.violatedDirective + ' ' + e.blockedURI)));
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error' || /CSP|hydrat|Content Security Policy/i.test(m.text())) issues.push(m.text()); });
  page.on('pageerror', e => issues.push('pageerror: ' + e.message));

  await page.goto(BASE + '/login');
  check('login page renders', await page.locator('text=KUJANG ID').first().isVisible());
  await page.getByText('TKO', { exact: true }).first().click();
  await page.fill('input[autocomplete=username]', 'hendra.wijaya');
  await page.fill('input[type=password]', 'demo123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.getByText('Tautkan Telegram').waitFor({ timeout: 10000 });
  const code = (await page.locator('b.mono').first().innerText()).trim();
  check('linking step shows one-time code', /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(code), code);
  await page.screenshot({ path: process.env.SHOT_DIR + '/01-link-step.png' });
  const from = { id: 1009, is_bot: false, username: 'hendra_tg' }, chat = { id: 1009, type: 'private' };
  await tg({ from, chat, text: '/link ' + code });
  await tg({ from, chat, contact: { phone_number: '6281200000009', user_id: 1009 } });
  await page.getByRole('button', { name: /sudah menautkan/ }).click();
  await page.getByText('Verifikasi', { exact: true }).waitFor({ timeout: 10000 });
  const otp = await lastOtp(1009);
  check('OTP delivered to the newly linked Telegram chat', /^\d{6}$/.test(otp || ''), otp);
  await page.screenshot({ path: process.env.SHOT_DIR + '/02-otp-step.png' });
  const boxes = page.locator('input.ob');
  for (let i = 0; i < 6; i++) await boxes.nth(i).fill(otp[i]);
  await page.waitForURL('**/dashboard', { timeout: 15000 });
  check('UI login lands on dashboard', page.url().endsWith('/dashboard'));
  const cookies = await ctx.cookies();
  check('Supabase cookie HttpOnly in the browser', cookies.some(c => /^sb-.+-auth-token/.test(c.name) && c.httpOnly), JSON.stringify(cookies.map(c => [c.name, c.httpOnly])));
  check('document.cookie cannot read the session', !(await page.evaluate(() => document.cookie)).includes('auth-token'));
  await page.screenshot({ path: process.env.SHOT_DIR + '/03-dashboard.png' });

  // hendra is penerima: visit its pages; then log in as admin rina (already linked) and visit everything
  for (const p of ['/tracking', '/handover', '/history', '/notifikasi']) { await page.goto(BASE + p); await page.waitForLoadState('networkidle'); }
  await page.locator('.pf').click(); await page.getByRole('button', { name: 'Telegram' }).click();
  await page.getByText('Tertaut', { exact: true }).waitFor({ timeout: 5000 });
  check('Telegram settings modal shows linked status', true);
  await page.screenshot({ path: process.env.SHOT_DIR + '/04-telegram-modal.png' });
  await page.getByRole('button', { name: 'Tutup' }).click();
  await page.locator('.pf').click(); await page.getByRole('button', { name: 'Logout' }).click();
  await page.waitForURL('**/login');
  check('logout returns to login', page.url().endsWith('/login'));
  await page.goto(BASE + '/dashboard'); check('after logout dashboard redirects to login', page.url().endsWith('/login'));

  await db.query('DELETE FROM rate_limits');
  await fetch('http://127.0.0.1:54321/__mock/reset-cooldown'); // e2e suite just sent rina an OTP (<60 s ago)
  await page.fill('input[autocomplete=username]', 'rina.marlina'); await page.fill('input[type=password]', 'demo123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.getByText('Verifikasi', { exact: true }).waitFor({ timeout: 10000 });
  const otp2 = await lastOtp(1001);
  for (let i = 0; i < 6; i++) await page.locator('input.ob').nth(i).fill(otp2[i]);
  await page.waitForURL('**/dashboard', { timeout: 15000 });
  const landed = [];
  for (const p of ['/registration', '/tracking', '/handover', '/history', '/report', '/master/jenis', '/master/kurir', '/notifikasi', '/dashboard']) {
    await page.goto(BASE + p); await page.waitForLoadState('networkidle'); landed.push(p + '->' + new URL(page.url()).pathname);
  }
  console.log('  landed:', landed.join(' '));
  await page.goto(BASE + '/registration'); await page.waitForLoadState('networkidle');
  await page.screenshot({ path: process.env.SHOT_DIR + '/05-admin-registration.png' });
  check('admin visited all pages', page.url().endsWith('/registration'), page.url());

  const csp = issues.filter(i => /CSP-VIOLATION|Content Security Policy/i.test(i));
  const hyd = issues.filter(i => /hydrat|did not match|418|423|425/i.test(i));
  check('no CSP violations across login + all pages', csp.length === 0, csp.join(' | '));
  check('no hydration errors', hyd.length === 0, hyd.join(' | '));
  check('no other console/page errors', issues.length === 0, issues.join(' | '));
  await browser.close(); await db.end();
  console.log(fails ? `BROWSER: ${fails} failed` : 'BROWSER: all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
