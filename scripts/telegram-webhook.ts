/**
 * Telegram webhook management for @DOTS_Verification_Bot (official Bot API, HTTPS only).
 *
 *   npm run tg:webhook -- set https://<your-vercel-domain>   # setWebhook + setMyCommands
 *   npm run tg:webhook -- info                               # getWebhookInfo diagnostics
 *   npm run tg:webhook -- delete                             # deleteWebhook (e.g. before rotating)
 *
 * Needs TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in .env (same values as Vercel Production).
 * There is NO polling mode: getUpdates would conflict with an active webhook.
 */
import 'dotenv/config';

const [cmd, arg] = process.argv.slice(2);
const token = process.env.TELEGRAM_BOT_TOKEN || '', secret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
const die = (m: string) => { console.error('✘ ' + m); process.exit(1); };
if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(token)) die('TELEGRAM_BOT_TOKEN kosong/format salah (format: 1234567890:AAE...).');

async function call(method: string, body: Record<string, unknown> = {}) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!j.ok) die(`${method}: ${j.description || r.status}`);
  return j.result;
}

function validateUrl(raw: string | undefined): string {
  if (!raw) die('Berikan URL produksi HTTPS, mis.: npm run tg:webhook -- set https://dots.example.com');
  let u: URL;
  try { u = new URL(raw!); } catch { return die('URL tidak valid.') as never; }
  if (u.protocol !== 'https:') die('Webhook wajib HTTPS.');
  if (/^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local$|^\[?::1\]?$/i.test(u.hostname)) die('URL localhost/privat tidak boleh dipakai untuk webhook produksi.');
  if (u.port && !['443', '80', '88', '8443'].includes(u.port)) die('Telegram hanya mendukung port 443, 80, 88, 8443.');
  return u.origin + '/api/telegram/webhook';
}

(async () => {
  const me = await call('getMe');
  console.log('Bot: @' + me.username + (process.env.TELEGRAM_BOT_USERNAME && process.env.TELEGRAM_BOT_USERNAME !== me.username ? '  (⚠ TELEGRAM_BOT_USERNAME berbeda!)' : ''));

  if (cmd === 'set') {
    if (!/^[A-Za-z0-9_-]{32,256}$/.test(secret)) die('TELEGRAM_WEBHOOK_SECRET wajib 32-256 karakter [A-Za-z0-9_-]. Buat: openssl rand -hex 32');
    const url = validateUrl(arg);
    // Pre-flight: the endpoint must exist and reject a request without the secret (expect 401, not 404).
    const probe = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => null);
    if (!probe) die('Endpoint tidak bisa dihubungi: ' + url);
    if (probe!.status === 404) die('Endpoint 404: deployment belum memuat /api/telegram/webhook.');
    if (probe!.status === 503) die('Endpoint 503: TELEGRAM_BOT_TOKEN / TELEGRAM_WEBHOOK_SECRET belum diisi di Vercel (lalu redeploy).');
    if (probe!.status !== 401) console.warn('⚠ Pre-flight tanpa secret mengembalikan ' + probe!.status + ' (seharusnya 401). Lanjut.');
    await call('setWebhook', { url, secret_token: secret, allowed_updates: ['message'], drop_pending_updates: true, max_connections: 20 });
    await call('setMyCommands', { commands: [
      { command: 'start', description: 'Informasi bot DOTS Verification' },
      { command: 'help', description: 'Bantuan' },
      { command: 'link', description: 'Tautkan Telegram ke akun DOTS: /link KODE' },
    ] });
    console.log('✔ setWebhook OK ->', url);
  } else if (cmd === 'delete') {
    await call('deleteWebhook', { drop_pending_updates: false });
    console.log('✔ deleteWebhook OK');
  } else if (cmd !== 'info') {
    die('Perintah: set <https-url> | info | delete');
  }
  const i = await call('getWebhookInfo');
  console.log({
    url: i.url || '(none)', pending_update_count: i.pending_update_count, allowed_updates: i.allowed_updates,
    last_error_date: i.last_error_date ? new Date(i.last_error_date * 1000).toISOString() : null, last_error_message: i.last_error_message ?? null,
  });
})().catch(e => die((e as Error).message));
