import { handle } from '../../../../server/api';
import { HttpError, requireUser } from '../../../../server/auth';
import { TelegramError, telegramConfigured, webhookInfo } from '../../../../server/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Admin-only diagnostics: Telegram getWebhookInfo (URL reduced to origin+path, no secrets). */
export const GET = () => handle(async () => {
  await requireUser(['admin']);
  if (!telegramConfigured()) throw new HttpError(503, 'Bot Telegram belum dikonfigurasi (TELEGRAM_BOT_TOKEN / TELEGRAM_WEBHOOK_SECRET).');
  try { return { ok: true, expectedPath: '/api/telegram/webhook', info: await webhookInfo() }; }
  catch (e) { if (e instanceof TelegramError) throw new HttpError(502, 'Telegram API: ' + e.description); throw e; }
});
