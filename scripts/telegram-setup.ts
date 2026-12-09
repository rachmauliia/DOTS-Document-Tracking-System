/**
 * Mendaftarkan webhook bot Telegram ke deployment DOTS.
 *   npm run tg:setup -- https://dots1-roan.vercel.app
 * Membutuhkan TELEGRAM_BOT_TOKEN dan TELEGRAM_WEBHOOK_SECRET di .env (sama dengan di Vercel).
 */
import 'dotenv/config';

const base = (process.argv[2] || process.env.APP_URL || '').replace(/\/$/, '');
const token = process.env.TELEGRAM_BOT_TOKEN, secret = process.env.TELEGRAM_WEBHOOK_SECRET;
if (!base.startsWith('https://')) { console.error('Berikan URL HTTPS aplikasi, mis. npm run tg:setup -- https://dots1-roan.vercel.app'); process.exit(1); }
if (!token || !/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(token)) { console.error('TELEGRAM_BOT_TOKEN kosong/format salah. Format yang benar: 1234567890:AAE... (angka, titik dua, lalu kode).'); process.exit(1); }
if (!secret || !/^[A-Za-z0-9_-]{32,256}$/.test(secret)) { console.error('TELEGRAM_WEBHOOK_SECRET wajib 32-256 karakter [A-Za-z0-9_-]. Buat dengan: openssl rand -hex 32'); process.exit(1); }

(async () => {
  const call = async (m: string, b: any) => (await fetch(`https://api.telegram.org/bot${token}/${m}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  const me = await call('getMe', {});
  if (!me.ok) { console.error('Token ditolak Telegram:', me.description); process.exit(1); }
  console.log('Bot:', '@' + me.result.username, '-> set TELEGRAM_BOT_USERNAME=' + me.result.username);
  const r = await call('setWebhook', { url: base + '/api/telegram/webhook', secret_token: secret, allowed_updates: ['message'], drop_pending_updates: true });
  console.log('setWebhook:', r.ok ? 'OK' : r.description);
  console.log(await call('getWebhookInfo', {}));
})();
