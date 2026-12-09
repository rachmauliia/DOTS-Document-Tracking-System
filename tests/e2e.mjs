/**
 * DOTS end-to-end security suite. Run via tests/run-e2e.sh (starts Postgres-backed app + mocks + real Edge Function).
 * Every check prints PASS/FAIL; the process exits 1 if anything fails. Nothing is skipped silently.
 */
import pg from 'pg';
import { createHash } from 'node:crypto';
const H = (k) => createHash('sha256').update(k).digest('hex');

const BASE = process.env.BASE || 'http://127.0.0.1:3100';
const TG = 'http://127.0.0.1:54322', SB = 'http://127.0.0.1:54321', HOOK = process.env.SEND_SMS_HOOK_URL;
const SECRET = process.env.TELEGRAM_WEBHOOK_SECRET;
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const q = async (s, p = []) => (await db.query(s, p)).rows;

let pass = 0, fail = 0; const failures = [];
const check = (name, cond, info = '') => { if (cond) { pass++; console.log('  PASS', name); } else { fail++; failures.push(name); console.log('  FAIL', name, info ? '→ ' + String(info).slice(0, 300) : ''); } };
const section = (t) => console.log('\n## ' + t);

/* ── tiny cookie-jar client ── */
class Client {
  constructor() { this.jar = new Map(); }
  cookieHeader() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  store(res) {
    for (const c of res.headers.getSetCookie?.() || []) {
      const [nv, ...attrs] = c.split(';'); const i = nv.indexOf('='); const k = nv.slice(0, i).trim(), v = nv.slice(i + 1).trim();
      const dead = attrs.some(a => /max-age=0\b/i.test(a.trim()) || /expires=thu, 01 jan 1970/i.test(a.trim()));
      if (dead || v === '') this.jar.delete(k); else this.jar.set(k, v);
    }
  }
  async req(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, { method, redirect: 'manual', headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(this.jar.size ? { Cookie: this.cookieHeader() } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
    this.store(res);
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
    return { status: res.status, headers: res.headers, json, text, setCookies: res.headers.getSetCookie?.() || [] };
  }
}

let upd = 1000;
let relaxTg = true; // reset the per-Telegram-user /link budget before each attempt (limiter asserted separately)
const tgUpdate = async (message, secret = SECRET, raw) => (relaxTg && message?.from && await q('DELETE FROM rate_limits WHERE key=$1', [H('tg-link:' + message.from.id)]), fetch(BASE + '/api/telegram/webhook', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(secret ? { 'X-Telegram-Bot-Api-Secret-Token': secret } : {}) },
  body: raw ?? JSON.stringify({ update_id: ++upd, ...(message ? { message } : {}) }),
}).then(async r => ({ status: r.status, json: await r.json().catch(() => null) })));
const msg = (tgId, text, extra = {}) => ({ message_id: ++upd, from: { id: tgId, is_bot: false, username: 'u' + tgId }, chat: { id: tgId, type: 'private' }, date: 1, ...(text !== undefined ? { text } : {}), ...extra });
const calls = async () => (await fetch(TG + '/__calls')).json();
const lastTo = async (chat) => (await calls()).filter(c => c.method === 'sendMessage' && String(c.body.chat_id) === String(chat)).at(-1);
const countTo = async (chat) => (await calls()).filter(c => c.method === 'sendMessage' && String(c.body.chat_id) === String(chat)).length;
const otpFrom = (call) => /<code>(\d{6})<\/code>/.exec(call?.body?.text || '')?.[1];
const codeOf = (j) => j?.code?.replace('-', '');
const IPS = ['unknown', '127.0.0.1', '::1', '::ffff:127.0.0.1'];
/** The suite performs far more logins than a human would; clear only the per-IP / per-send budgets
 *  (the lockout and limiter behaviour itself is asserted explicitly in section C/E). */
const relax = (uid) => q('DELETE FROM rate_limits WHERE key = ANY($1)', [[...IPS.flatMap(ip => ['login-ip:' + ip, 'otp-ip:' + ip, 'resend-ip:' + ip]), 'otp-send:' + uid, 'linkcode:' + uid].map(H)]);
const login = async (c, user, pass = 'demo123', tipe = 'TKO') => { await relax(user.split('.')[0]); return c.req('POST', '/api/auth/login', { tipe, user, pass }); };

(async () => {
  // fixtures: real phones for rina (admin) + dewi (penerima); budi keeps the masked seed number
  await q("UPDATE users SET hp='+62 812-0000-0001' WHERE id='rina'");
  await q("UPDATE users SET hp='081200000002' WHERE id='dewi'");

  section('A. Security headers');
  const anon = new Client();
  const p1 = await anon.req('GET', '/login'), p2 = await anon.req('GET', '/login');
  const h = p1.headers, csp = h.get('content-security-policy') || '';
  check('page 200', p1.status === 200, p1.status);
  check('HSTS max-age=63072000; includeSubDomains', h.get('strict-transport-security') === 'max-age=63072000; includeSubDomains', h.get('strict-transport-security'));
  check('CSP has per-request nonce + strict-dynamic', /script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/.test(csp), csp);
  const scriptSrc = csp.split(';').find(d => d.trim().startsWith('script-src')) || '';
  check("CSP script-src has no 'unsafe-inline' / 'unsafe-eval'", !/'unsafe-inline'|'unsafe-eval'/.test(scriptSrc), scriptSrc);
  for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'", "connect-src 'self'", "img-src 'self' data: blob:"]) check('CSP ' + d, csp.includes(d), csp);
  check('nonce changes per request', csp !== p2.headers.get('content-security-policy'));
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  check('HTML <script> tags carry the nonce', nonce && p1.text.includes(`nonce="${nonce}"`));
  check('X-Frame-Options DENY', h.get('x-frame-options') === 'DENY');
  check('X-Content-Type-Options nosniff', h.get('x-content-type-options') === 'nosniff');
  check('Referrer-Policy strict-origin-when-cross-origin', h.get('referrer-policy') === 'strict-origin-when-cross-origin');
  const pp = h.get('permissions-policy') || '';
  check('Permissions-Policy: microphone=(), geolocation=(), camera=(self)', pp.includes('microphone=()') && pp.includes('geolocation=()') && pp.includes('camera=(self)'), pp);
  check('X-Permitted-Cross-Domain-Policies none', h.get('x-permitted-cross-domain-policies') === 'none');
  check('COOP same-origin / CORP same-origin', h.get('cross-origin-opener-policy') === 'same-origin' && h.get('cross-origin-resource-policy') === 'same-origin');
  check('no X-Powered-By', !h.get('x-powered-by'));
  const api = await anon.req('GET', '/api/state');
  check('API unauthenticated → 401', api.status === 401, api.status);
  check("API CSP default-src 'none'", (api.headers.get('content-security-policy') || '').startsWith("default-src 'none'"), api.headers.get('content-security-policy'));
  check('API Cache-Control no-store + HSTS + nosniff', /no-store/.test(api.headers.get('cache-control') || '') && !!api.headers.get('strict-transport-security') && api.headers.get('x-content-type-options') === 'nosniff');
  const red = await anon.req('GET', '/dashboard');
  check('protected page without session → redirect /login (with CSP)', red.status === 307 && /\/login$/.test(red.headers.get('location') || '') && !!red.headers.get('content-security-policy'), red.status + ' ' + red.headers.get('location'));

  section('B. Telegram webhook & bot');
  check('no secret → 401', (await tgUpdate(msg(5000, '/start'), null)).status === 401);
  check('wrong secret → 401', (await tgUpdate(msg(5000, '/start'), 'x'.repeat(64))).status === 401);
  check('invalid JSON → 400', (await tgUpdate(null, SECRET, '{not json')).status === 400);
  const unsup = await tgUpdate(null, SECRET, JSON.stringify({ update_id: ++upd, edited_message: { foo: 1 } }));
  check('unsupported update → 200 ignored', unsup.status === 200 && unsup.json?.ignored === true, JSON.stringify(unsup));
  const g = await fetch(BASE + '/api/telegram/webhook');
  check('GET webhook → 405 (route exists, not 404)', g.status === 405, g.status);
  const big = await fetch(BASE + '/api/telegram/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': SECRET }, body: JSON.stringify({ update_id: ++upd, pad: 'x'.repeat(70000) }) });
  check('oversized body → 413', big.status === 413, big.status);
  await tgUpdate(msg(5000, '/start'));
  const start = await lastTo(5000);
  check('/start → exact welcome text', start?.body?.text === 'Welcome to DOTS Verification!\nYour Telegram account can be connected to your DOTS account to receive secure login verification codes.\nPlease log in to the DOTS website and follow the Telegram linking instructions.', start?.body?.text);
  await tgUpdate(msg(5000, '/help')); check('/help → lists /link', /\/link KODE/.test((await lastTo(5000))?.body?.text || ''));
  await tgUpdate(msg(5000, '/hack')); check('unknown command → safe reply', /tidak dikenal/.test((await lastTo(5000))?.body?.text || ''));
  const before = await countTo(-100123);
  await tgUpdate({ message_id: 1, from: { id: 5001, is_bot: false }, chat: { id: -100123, type: 'group' }, text: '/start' });
  check('group chat ignored (no reply)', (await countTo(-100123)) === before);
  const dupBody = JSON.stringify({ update_id: 777777, message: msg(5000, '/help') });
  const n0 = await countTo(5000); await tgUpdate(null, SECRET, dupBody); const d2 = await tgUpdate(null, SECRET, dupBody);
  check('duplicate update_id processed once', d2.json?.duplicate === true && (await countTo(5000)) === n0 + 1, JSON.stringify(d2.json));
  await tgUpdate({ ...msg(5002, '/start'), from: { id: 5002, is_bot: true } });
  check('messages from bots ignored', (await countTo(5002)) === 0);

  section('C. Login step 1 (password) & anti-enumeration');
  const c0 = new Client();
  const bad1 = await login(c0, 'rina.marlina', 'wrong'), bad2 = await login(c0, 'no.such.user', 'wrong');
  check('wrong password vs unknown user → same 401 message', bad1.status === 401 && bad2.status === 401 && bad1.json?.error === bad2.json?.error, JSON.stringify([bad1.json, bad2.json]));
  const lc = new Client(); const lr = [];
  for (let i = 0; i < 4; i++) lr.push((await login(lc, 'siti.aminah', 'wrong')).status);
  const lockedOk = await login(lc, 'siti.aminah', 'demo123');
  check('3 failures → locked (4th 429) and correct password also refused while locked', lr.join() === '401,401,401,429' && lockedOk.status === 429, lr.join() + ' / ' + lockedOk.status);
  const bm = await login(new Client(), 'budi.santoso', 'demo123', 'TKNO');
  check('account without complete phone → 409, no OTP', bm.status === 409, JSON.stringify(bm.json));
  const tipeBad = await login(new Client(), 'rina.marlina', 'demo123', 'TKNO');
  check('wrong account type rejected', tipeBad.status === 400);
  const badBody = await new Client().req('POST', '/api/auth/login', { tipe: 'X', user: 'a', pass: 'b', role: 'admin' });
  check('Zod rejects invalid body', badBody.status === 400);
  const nonJson = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' });
  check('non-JSON body → 415', nonJson.status === 415);

  section('D. Telegram account linking');
  const rc = new Client();
  const l1 = await login(rc, 'rina.marlina');
  check('unlinked user → needLink + one-time code', l1.status === 200 && l1.json?.needLink === true && /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(l1.json?.code || ''), JSON.stringify(l1.json));
  check('no session/challenge cookie for linking step', !rc.jar.has('dots_pre') && ![...rc.jar.keys()].some(k => k.startsWith('sb-')));
  const stored = await q('SELECT code_hash FROM telegram_link_codes WHERE user_id=$1 AND used_at IS NULL', ['rina']);
  check('only a SHA-256 hash is stored (not the code)', stored.length === 1 && /^[0-9a-f]{64}$/.test(stored[0].code_hash) && stored[0].code_hash !== codeOf(l1.json));
  check('code TTL = 5 min', (await q("SELECT EXTRACT(EPOCH FROM expires_at-created_at)::int s FROM telegram_link_codes WHERE user_id='rina' AND used_at IS NULL"))[0].s === 300);
  await tgUpdate(msg(1001, '/link ZZZZZ-ZZZZZ')); check('invalid code rejected', /tidak valid/.test((await lastTo(1001))?.body?.text || ''));
  await tgUpdate(msg(1001, '/link abc')); check('malformed code → format help', /Format/.test((await lastTo(1001))?.body?.text || ''));
  await tgUpdate(msg(1001, '/link ' + l1.json.code));
  const ask = await lastTo(1001);
  check('valid code → asks for own phone (request_contact)', ask?.body?.reply_markup?.keyboard?.[0]?.[0]?.request_contact === true, JSON.stringify(ask?.body));
  await tgUpdate(msg(1001, undefined, { contact: { phone_number: '+6281200000001', user_id: 4242 } }));
  check("someone else's contact refused", /nomor Anda sendiri/.test((await lastTo(1001))?.body?.text || ''));
  await tgUpdate(msg(1001, undefined, { contact: { phone_number: '+6289999999999', user_id: 1001 } }));
  check('phone mismatch → refused, code burned', /tidak cocok/.test((await lastTo(1001))?.body?.text || '') && (await q("SELECT 1 FROM telegram_links WHERE user_id='rina'")).length === 0);
  await tgUpdate(msg(1001, '/link ' + l1.json.code));
  check('burned code cannot be reused', /tidak valid/.test((await lastTo(1001))?.body?.text || ''));
  const l2 = await login(new Client(), 'rina.marlina');
  await tgUpdate(msg(2001, '/link ' + l2.json.code));          // attacker claims first
  await tgUpdate(msg(1001, '/link ' + l2.json.code));          // victim/other user tries same code
  check('code claimed by one Telegram user cannot be taken over by another', /tidak valid/.test((await lastTo(1001))?.body?.text || ''));
  await tgUpdate(msg(2001, undefined, { contact: { phone_number: '+6281111111111', user_id: 2001 } }));
  check('attacker with stolen password but different phone cannot link', /tidak cocok/.test((await lastTo(2001))?.body?.text || '') && (await q("SELECT 1 FROM telegram_links WHERE user_id='rina'")).length === 0);
  const l3 = await login(new Client(), 'rina.marlina');
  await q("UPDATE telegram_link_codes SET expires_at=now()-interval '1 second' WHERE user_id='rina' AND used_at IS NULL");
  await tgUpdate(msg(1001, '/link ' + l3.json.code));
  check('expired code rejected', /kedaluwarsa/.test((await lastTo(1001))?.body?.text || ''));
  const l4 = await login(new Client(), 'rina.marlina');
  const old = (await login(new Client(), 'rina.marlina')).json; // newer code invalidates l4
  await tgUpdate(msg(1001, '/link ' + l4.json.code));
  check('generating a new code invalidates the previous one', /tidak valid/.test((await lastTo(1001))?.body?.text || ''));
  await tgUpdate(msg(1001, '/start link-' + codeOf(old)));      // deep-link form
  await tgUpdate(msg(1001, undefined, { contact: { phone_number: '+62 812 0000 0001', user_id: 1001 } }));
  const link = await q("SELECT tg_user_id::text, chat_id::text FROM telegram_links WHERE user_id='rina'");
  check('valid code + matching phone → linked (numeric user id + private chat id)', link.length === 1 && link[0].tg_user_id === '1001' && link[0].chat_id === '1001', JSON.stringify(link));
  check('confirmation message sent', /berhasil ditautkan/.test((await lastTo(1001))?.body?.text || ''));
  check('no unused codes left after linking', (await q("SELECT 1 FROM telegram_link_codes WHERE user_id='rina' AND used_at IS NULL")).length === 0);
  await tgUpdate(msg(1003, '/link ' + old.code));
  check('used code cannot be replayed by another Telegram account', /tidak valid/.test((await lastTo(1003))?.body?.text || ''));
  const dl = await login(new Client(), 'dewi.lestari');
  await tgUpdate(msg(1001, '/link ' + dl.json.code));
  check('Telegram already linked to another DOTS user → refused', /sudah tertaut ke akun DOTS lain/.test((await lastTo(1001))?.body?.text || ''));
  relaxTg = false;
  const rl = [];
  for (let i = 0; i < 6; i++) { await tgUpdate(msg(3001, '/link AAAAA-AAAAA')); rl.push(/Terlalu banyak/.test((await lastTo(3001))?.body?.text || '')); }
  check('/link brute force limited per Telegram user (6th attempt blocked)', rl.slice(0, 5).every(x => !x) && rl[5] === true, JSON.stringify(rl));
  relaxTg = true;
  check('linking API requires authenticated session', (await new Client().req('POST', '/api/telegram/link')).status === 401);
  check('cross-site POST rejected (CSRF)', (await new Client().req('POST', '/api/telegram/link', {}, { Origin: 'https://evil.example' })).status === 403);
  const audits = await q('SELECT DISTINCT event FROM telegram_link_audit');
  check('linking audit records written', ['code_created', 'linked', 'invalid_code', 'phone_mismatch', 'already_linked'].every(e => audits.some(a => a.event === e)), JSON.stringify(audits));

  section('E. OTP via Supabase Auth → Send SMS Hook (Edge Function) → Telegram');
  const sc = new Client();
  const o1 = await login(sc, 'rina.marlina');
  check('linked user → OTP sent via Telegram channel', o1.status === 200 && o1.json?.channel === 'telegram' && /••••/.test(o1.json?.hp || ''), JSON.stringify(o1.json));
  check('challenge cookie HttpOnly', sc.jar.has('dots_pre') && o1.setCookies.some(c => c.startsWith('dots_pre=') && /HttpOnly/i.test(c)));
  const otpMsg = await lastTo(1001), otp = otpFrom(otpMsg);
  check('Edge Function delivered Supabase OTP to linked chat (protect_content)', !!otp && otpMsg.body.protect_content === true, JSON.stringify(otpMsg?.body));
  const dump = JSON.stringify(await q("SELECT row_to_json(t)::text j FROM (SELECT * FROM auth_challenges) t UNION ALL SELECT row_to_json(t)::text FROM (SELECT * FROM otp_delivery_audit) t UNION ALL SELECT row_to_json(t)::text FROM (SELECT * FROM telegram_link_audit) t"));
  check('plaintext OTP not stored in any DOTS table', !dump.includes(otp));
  check('OTP delivery audited (status sent)', (await q("SELECT 1 FROM otp_delivery_audit WHERE user_id='rina' AND status='sent'")).length >= 1);
  const rs = await sc.req('POST', '/api/auth/resend');
  check('resend within 60 s → 429 cooldown', rs.status === 429, JSON.stringify(rs.json));
  const w1 = await sc.req('POST', '/api/auth/otp', { code: otp === '000000' ? '111111' : '000000' });
  check('incorrect OTP → 401 (attempt 1 of 3)', w1.status === 401 && /1 dari 3/.test(w1.json?.error || ''), JSON.stringify(w1.json));
  check('no session after incorrect OTP', ![...sc.jar.keys()].some(k => k.startsWith('sb-')));
  const ok = await sc.req('POST', '/api/auth/otp', { code: otp });
  check('valid OTP → 200 and Supabase session created', ok.status === 200 && [...sc.jar.keys()].some(k => /^sb-.+-auth-token/.test(k)), JSON.stringify(ok.json));
  check('Supabase auth cookie is HttpOnly', ok.setCookies.some(c => /^sb-.+-auth-token/.test(c) && /HttpOnly/i.test(c)), ok.setCookies.join(' | '));
  check('challenge removed after success', !sc.jar.has('dots_pre') && (await q("SELECT 1 FROM auth_challenges WHERE user_id='rina'")).length === 0);
  const st = await sc.req('GET', '/api/state');
  check('session works: /api/state as admin', st.status === 200 && st.json?.me?.role === 'admin', st.status);
  const pg1 = await sc.req('GET', '/dashboard');
  check('protected page renders with session', pg1.status === 200, pg1.status);
  check('/login redirects signed-in user', (await sc.req('GET', '/login')).status === 307);
  check('admin page accessible to admin', (await sc.req('GET', '/registration')).status === 200);
  const wi = await sc.req('GET', '/api/telegram/webhook-info');
  check('admin getWebhookInfo diagnostics (URL without query string)', wi.status === 200 && wi.json?.info?.url === 'https://example.vercel.app/api/telegram/webhook', JSON.stringify(wi.json));
  const ls = await sc.req('GET', '/api/telegram/link');
  check('link status visible to owner', ls.json?.linked === true);

  // replay: same OTP again on a new challenge
  await fetch(SB + '/__mock/reset-cooldown');
  const rp = new Client(); await login(rp, 'rina.marlina');
  const rpr = await rp.req('POST', '/api/auth/otp', { code: otp });
  check('reused (already consumed) OTP rejected', rpr.status === 401, JSON.stringify(rpr.json));
  // lockout
  const lk = new Client(); await fetch(SB + '/__mock/reset-cooldown'); await login(lk, 'rina.marlina');
  const st3 = [];
  for (let i = 0; i < 3; i++) st3.push((await lk.req('POST', '/api/auth/otp', { code: '000001' })).status);
  const after = await lk.req('POST', '/api/auth/otp', { code: otpFrom(await lastTo(1001)) });
  check('3 wrong OTPs → locked; correct code afterwards still refused', st3.join() === '401,401,429' && after.status === 410, st3.join() + ' / ' + after.status);
  // replayed challenge cookie cannot reset the attempt counter
  const rc2 = new Client(); await fetch(SB + '/__mock/reset-cooldown'); await login(rc2, 'rina.marlina');
  const saved = rc2.jar.get('dots_pre'); await rc2.req('POST', '/api/auth/otp', { code: '000002' });
  rc2.jar.set('dots_pre', saved); const again = await rc2.req('POST', '/api/auth/otp', { code: '000003' });
  check('replaying the challenge cookie does not reset attempts (server-side counter)', /2 dari 3/.test(again.json?.error || ''), JSON.stringify(again.json));
  // expired OTP
  const ex = new Client(); await fetch(SB + '/__mock/reset-cooldown'); await login(ex, 'rina.marlina');
  const exOtp = otpFrom(await lastTo(1001)); await fetch(SB + '/__mock/expire-otps');
  check('expired OTP rejected', (await ex.req('POST', '/api/auth/otp', { code: exOtp })).status === 401);
  // resend after cooldown works
  await fetch(SB + '/__mock/reset-cooldown'); await q("UPDATE auth_challenges SET last_sent_at=now()-interval '61 seconds'");
  const rs2 = await ex.req('POST', '/api/auth/resend');
  check('resend after 60 s → new OTP sent', rs2.status === 200, JSON.stringify(rs2.json));
  // Telegram delivery failure
  await fetch(TG + '/__fail?chats=1001'); await fetch(SB + '/__mock/reset-cooldown');
  const tf = new Client(); const tfr = await login(tf, 'rina.marlina');
  check('Telegram delivery failure → login step returns 502, no challenge', tfr.status === 502 && !tf.jar.has('dots_pre'), JSON.stringify(tfr.json));
  check('delivery failure audited', (await q("SELECT 1 FROM otp_delivery_audit WHERE status='telegram_error'")).length >= 1);
  await fetch(TG + '/__fail?chats=');
  // Supabase auth failure (signInWithOtp rate limited by Supabase)
  const sf = new Client(); await login(sf, 'rina.marlina'); const sf2 = await login(new Client(), 'rina.marlina');
  check('Supabase Auth error (rate limit) → 429, not a crash', sf2.status === 429, JSON.stringify(sf2.json));

  section('F. Send SMS Hook (Edge Function) direct');
  const un = await fetch(HOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: { id: '00000000-0000-0000-0000-000000000000', phone: '6281200000001' }, sms: { otp: '123456' } }) });
  check('unsigned hook request → 401', un.status === 401, un.status);
  const forged = await fetch(HOOK, { method: 'POST', headers: { 'Content-Type': 'application/json', 'webhook-id': 'msg_1', 'webhook-timestamp': String(Math.floor(Date.now() / 1000)), 'webhook-signature': 'v1,AAAA' }, body: '{}' });
  check('forged signature → 401', forged.status === 401);
  check('GET on hook → 405', (await fetch(HOOK)).status === 405);
  const { Webhook } = await import('standardwebhooks');
  const signed = async (payload) => { const id = 'msg_' + Date.now() + Math.random(), ts = new Date(), b = JSON.stringify(payload); return fetch(HOOK, { method: 'POST', headers: { 'Content-Type': 'application/json', 'webhook-id': id, 'webhook-timestamp': String(Math.floor(ts / 1000)), 'webhook-signature': new Webhook(process.env.SEND_SMS_HOOK_SECRET.replace('v1,whsec_', '')).sign(id, ts, b) }, body: b }); };
  const unknownUser = await signed({ user: { id: crypto.randomUUID(), phone: '6281299999999' }, sms: { otp: '123456' } });
  check('signed hook for unknown auth user → 400', unknownUser.status === 400);
  const badPayload = await signed({ user: { id: 'x' }, sms: {} });
  check('signed hook with invalid payload → 400', badPayload.status === 400);
  const rinaAuth = (await q("SELECT auth_user_id::text a FROM users WHERE id='rina'"))[0].a;
  const mism = await signed({ user: { id: rinaAuth, phone: '6289999999999' }, sms: { otp: '123456' } });
  check('hook phone ≠ DOTS phone → 400 (defence in depth)', mism.status === 400);
  const tsOld = await (async () => { const id = 'msg_old', ts = new Date(Date.now() - 10 * 60_000), b = '{}'; return fetch(HOOK, { method: 'POST', headers: { 'Content-Type': 'application/json', 'webhook-id': id, 'webhook-timestamp': String(Math.floor(ts / 1000)), 'webhook-signature': new Webhook(process.env.SEND_SMS_HOOK_SECRET.replace('v1,whsec_', '')).sign(id, ts, b) }, body: b }); })();
  check('stale (10 min old) signed request → 401 (replay protection)', tsOld.status === 401);

  section('G. Roles, logout, session persistence');
  // link + login dewi (penerima)
  const dc = new Client(); const d1 = await login(dc, 'dewi.lestari');
  await tgUpdate(msg(1002, '/link ' + d1.json.code)); await tgUpdate(msg(1002, undefined, { contact: { phone_number: '6281200000002', user_id: 1002 } }));
  await login(dc, 'dewi.lestari'); const dOtp = otpFrom(await lastTo(1002));
  const dv = await dc.req('POST', '/api/auth/otp', { code: dOtp });
  check('second user (penerima) full flow works', dv.status === 200, JSON.stringify(dv.json));
  check('penerima cannot create documents (403)', (await dc.req('POST', '/api/docs', { nama: 'x', jenisId: 'JD-001', tipe: 'Umum', pengirim: 'a', penerima: 'b' })).status === 403);
  check('penerima cannot reset (403)', (await dc.req('POST', '/api/reset')).status === 403);
  check('penerima redirected away from admin page', (await dc.req('GET', '/registration')).status === 307);
  check('penerima cannot read webhook diagnostics (403)', (await dc.req('GET', '/api/telegram/webhook-info')).status === 403);
  const dst = await dc.req('GET', '/api/state');
  check('penerima only sees own documents', dst.status === 200 && dst.json.docs.every(d => d.penerima === 'Dewi Lestari'), dst.json?.docs?.length);
  check('session persists across requests', (await dc.req('GET', '/api/state')).status === 200);
  const stolen = new Map(dc.jar);
  const lo = await dc.req('POST', '/api/auth/logout');
  check('logout → 200 and auth cookies cleared', lo.status === 200 && ![...dc.jar.keys()].some(k => k.startsWith('sb-')));
  const reuse = new Client(); reuse.jar = stolen;
  check('old (stolen) cookies rejected after logout (session revoked at Supabase)', (await reuse.req('GET', '/api/state')).status === 401);
  const fake = new Client(); fake.jar.set('sb-127-auth-token', 'base64-' + Buffer.from(JSON.stringify({ access_token: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.', refresh_token: 'x' })).toString('base64url'));
  check('forged auth cookie rejected', (await fake.req('GET', '/api/state')).status === 401);

  section('H. Distributed rate limiting & secrets');
  check('rate limit counters persisted in Postgres (hashed keys)', (await q('SELECT key FROM rate_limits')).every(r => /^[0-9a-f]{64}$/.test(r.key)));
  const html = (await new Client().req('GET', '/login')).text;
  check('no secrets in HTML', ![process.env.TELEGRAM_BOT_TOKEN, process.env.SUPABASE_SERVICE_ROLE_KEY, SECRET].some(s => html.includes(s)));

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail) console.log('FAILED:\n - ' + failures.join('\n - '));
  await db.end();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
