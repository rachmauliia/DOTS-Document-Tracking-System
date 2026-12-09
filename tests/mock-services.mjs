/**
 * TEST-ONLY mock of the external services DOTS talks to, so the e2e suite runs without real credentials:
 *   :54321  Supabase subset  -> /auth/v1 (GoTrue: otp, verify, user, logout, token, admin/users)
 *                               /rest/v1 (PostgREST: the 3 queries the send-sms Edge Function makes, backed by real Postgres)
 *           The /otp endpoint calls the REAL Edge Function (SEND_SMS_HOOK_URL) with a Standard Webhooks signature.
 *   :54322  Telegram Bot API -> records every call; chat ids in TG_FAIL_CHATS fail with 403 (bot blocked).
 * This is NOT production code and is not imported by the app.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import pg from 'pg';
import { Webhook } from 'standardwebhooks';

const SERVICE_KEY = process.env.MOCK_SERVICE_KEY, ANON_KEY = process.env.MOCK_ANON_KEY;
const HOOK_URL = process.env.SEND_SMS_HOOK_URL, HOOK_SECRET = process.env.SEND_SMS_HOOK_SECRET; // "v1,whsec_<base64>"
const JWT_SECRET = crypto.randomBytes(32);
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

const users = new Map();     // id -> user
const otps = new Map();      // phone -> { otp, exp, used, sentAt }
const sessions = new Map();  // session_id -> { uid, revoked, refresh }
export const tgCalls = [];
const failChats = new Set((process.env.TG_FAIL_CHATS || '').split(',').filter(Boolean).map(String));

const b64u = (b) => Buffer.from(b).toString('base64url');
const sign = (payload) => { const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), p = b64u(JSON.stringify(payload)); return `${h}.${p}.${b64u(crypto.createHmac('sha256', JWT_SECRET).update(h + '.' + p).digest())}`; };
const verifyJwt = (t) => {
  const [h, p, s] = String(t || '').split('.');
  if (!s || b64u(crypto.createHmac('sha256', JWT_SECRET).update(h + '.' + p).digest()) !== s) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url')); return c.exp * 1000 > Date.now() ? c : null;
};
const body = (req) => new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { r(d ? JSON.parse(d) : {}); } catch { r({}); } }); });
const send = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const pub = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', phone: u.phone, phone_confirmed_at: u.created_at, app_metadata: u.app_metadata, user_metadata: {}, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at, identities: [] });
const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer /, '');

function issueSession(u) {
  const sid = crypto.randomUUID(), refresh = crypto.randomBytes(16).toString('hex'), exp = Math.floor(Date.now() / 1000) + 3600;
  sessions.set(sid, { uid: u.id, revoked: false, refresh });
  const access_token = sign({ sub: u.id, aud: 'authenticated', role: 'authenticated', exp, iat: exp - 3600, session_id: sid, phone: u.phone, app_metadata: u.app_metadata, iss: 'http://127.0.0.1:54321/auth/v1' });
  return { access_token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refresh, user: pub(u) };
}

async function auth(req, res, path, q) {
  const apikey = req.headers.apikey;
  if (apikey !== ANON_KEY && apikey !== SERVICE_KEY) return send(res, 401, { code: 'no_api_key', msg: 'Invalid API key' });
  const isAdmin = bearer(req) === SERVICE_KEY;
  if (path.startsWith('/admin/users')) {
    if (!isAdmin) return send(res, 403, { code: 'not_admin', msg: 'User not allowed' });
    const id = path.split('/')[3];
    if (req.method === 'POST') {
      const b = await body(req);
      if ([...users.values()].some(u => u.phone === b.phone)) return send(res, 422, { code: 'phone_exists', msg: 'Phone number already registered' });
      const u = { id: crypto.randomUUID(), phone: String(b.phone).replace(/\D/g, ''), app_metadata: { provider: 'phone', ...(b.app_metadata || {}) }, created_at: new Date().toISOString(), last_sign_in_at: null };
      users.set(u.id, u); return send(res, 200, pub(u));
    }
    const u = users.get(id); if (!u) return send(res, 404, { code: 'user_not_found', msg: 'User not found' });
    if (req.method === 'GET') return send(res, 200, pub(u));
    if (req.method === 'PUT') { const b = await body(req); if (b.phone) u.phone = String(b.phone).replace(/\D/g, ''); if (b.app_metadata) u.app_metadata = { ...u.app_metadata, ...b.app_metadata }; return send(res, 200, pub(u)); }
  }
  if (path === '/otp' && req.method === 'POST') {
    const b = await body(req); const phone = String(b.phone || '').replace(/\D/g, '');
    const u = [...users.values()].find(x => x.phone === phone);
    if (!u) return send(res, 422, { code: 'otp_disabled', msg: 'Signups not allowed for otp' });
    const prev = otps.get(phone);
    if (prev && Date.now() - prev.sentAt < 60_000) return send(res, 429, { code: 'over_sms_send_rate_limit', msg: 'For security purposes, you can only request this after 60 seconds.' });
    const otp = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const payload = JSON.stringify({ user: pub(u), sms: { otp } });
    const id = 'msg_' + crypto.randomUUID(), ts = new Date();
    const signature = new Webhook(HOOK_SECRET.replace('v1,whsec_', '')).sign(id, ts, payload);
    let hr; try { hr = await fetch(HOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'webhook-id': id, 'webhook-timestamp': String(Math.floor(ts / 1000)), 'webhook-signature': signature }, body: payload }); }
    catch { return send(res, 500, { code: 'hook_timeout', msg: 'Failed to reach hook' }); }
    const hj = await hr.json().catch(() => ({}));
    if (!hr.ok) return send(res, hj?.error?.http_code || 500, { code: 'unexpected_failure', msg: hj?.error?.message || 'Error running hook' });
    otps.set(phone, { otp, exp: Date.now() + (Number(process.env.MOCK_OTP_TTL_MS) || 300_000), used: false, sentAt: Date.now() });
    return send(res, 200, {});
  }
  if (path === '/verify' && req.method === 'POST') {
    const b = await body(req); const phone = String(b.phone || '').replace(/\D/g, ''), o = otps.get(phone);
    if (!o || o.used || o.exp < Date.now() || o.otp !== b.token || b.type !== 'sms') return send(res, 403, { code: 'otp_expired', msg: 'Token has expired or is invalid' });
    o.used = true;
    const u = [...users.values()].find(x => x.phone === phone); u.last_sign_in_at = new Date().toISOString();
    return send(res, 200, issueSession(u));
  }
  if (path === '/user' && req.method === 'GET') {
    const c = verifyJwt(bearer(req)); const s = c && sessions.get(c.session_id);
    if (!c || !s || s.revoked) return send(res, 403, { code: 'session_not_found', msg: 'Session from session_id claim in JWT does not exist' });
    return send(res, 200, pub(users.get(c.sub)));
  }
  if (path === '/logout' && req.method === 'POST') {
    const c = verifyJwt(bearer(req)); if (c && sessions.get(c.session_id)) sessions.get(c.session_id).revoked = true;
    res.writeHead(204); return res.end();
  }
  if (path === '/token' && q.get('grant_type') === 'refresh_token') {
    const b = await body(req); const e = [...sessions.entries()].find(([, s]) => s.refresh === b.refresh_token && !s.revoked);
    if (!e) return send(res, 400, { code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
    e[1].revoked = true; return send(res, 200, issueSession(users.get(e[1].uid)));
  }
  if (path === '/.well-known/jwks.json') return send(res, 200, { keys: [] });
  return send(res, 404, { code: 'not_found', msg: path });
}

async function rest(req, res, table, q) {
  if (req.headers.apikey !== SERVICE_KEY || bearer(req) !== SERVICE_KEY) return send(res, 401, { message: 'service role required in this mock' });
  const eq = (k) => (q.get(k) || '').replace(/^eq\./, '');
  if (req.method === 'GET' && table === 'users') return send(res, 200, (await db.query('SELECT id, hp FROM users WHERE auth_user_id::text=$1', [eq('auth_user_id')])).rows);
  if (req.method === 'GET' && table === 'telegram_links') return send(res, 200, (await db.query('SELECT chat_id::float8 AS chat_id FROM telegram_links WHERE user_id=$1', [eq('user_id')])).rows);
  if (req.method === 'POST' && table === 'otp_delivery_audit') {
    const b = await body(req); const r = Array.isArray(b) ? b[0] : b;
    await db.query('INSERT INTO otp_delivery_audit(auth_user_id,user_id,status,detail) VALUES ($1,$2,$3,$4)', [r.auth_user_id, r.user_id, r.status, r.detail]);
    res.writeHead(201); return res.end();
  }
  return send(res, 404, { message: 'not mocked' });
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname.startsWith('/auth/v1')) return await auth(req, res, u.pathname.slice(8), u.searchParams);
    if (u.pathname.startsWith('/rest/v1/')) return await rest(req, res, u.pathname.slice(9), u.searchParams);
    if (u.pathname === '/__mock/users') return send(res, 200, [...users.values()]);
    if (u.pathname === '/__mock/expire-otps') { for (const o of otps.values()) o.exp = 0; return send(res, 200, {}); }
    if (u.pathname === '/__mock/reset-cooldown') { for (const o of otps.values()) o.sentAt = 0; return send(res, 200, {}); }
    send(res, 404, {});
  } catch (e) { console.error('[mock supabase]', e); send(res, 500, { msg: 'mock error' }); }
}).listen(54321, '127.0.0.1');

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__calls') return send(res, 200, tgCalls);
  if (u.pathname === '/__fail') { failChats.clear(); (u.searchParams.get('chats') || '').split(',').filter(Boolean).forEach(c => failChats.add(c)); return send(res, 200, {}); }
  const m = /^\/bot([^/]+)\/(\w+)$/.exec(u.pathname);
  if (!m) return send(res, 404, { ok: false, description: 'Not Found' });
  if (m[1] !== process.env.TELEGRAM_BOT_TOKEN) return send(res, 401, { ok: false, error_code: 401, description: 'Unauthorized' });
  const b = await body(req); tgCalls.push({ method: m[2], body: b });
  if (m[2] === 'sendMessage' && failChats.has(String(b.chat_id))) return send(res, 403, { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' });
  if (m[2] === 'getWebhookInfo') return send(res, 200, { ok: true, result: { url: 'https://example.vercel.app/api/telegram/webhook?x=1', pending_update_count: 0, allowed_updates: ['message'] } });
  send(res, 200, { ok: true, result: m[2] === 'sendMessage' ? { message_id: tgCalls.length } : true });
}).listen(54322, '127.0.0.1');

console.log('mock services up');
