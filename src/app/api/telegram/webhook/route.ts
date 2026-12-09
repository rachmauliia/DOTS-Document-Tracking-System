import { query } from '../../../../server/db';
import { TelegramError, telegramConfigured, validWebhookSecret } from '../../../../server/telegram';
import { Update, handleUpdate } from '../../../../server/telegramBot';

/**
 * POST /api/telegram/webhook  — Telegram Bot API webhook (registered with `npm run tg:webhook -- set <https-url>`).
 * NOT the Supabase Send SMS Hook (that is supabase/functions/send-sms).
 *
 * Status codes:
 *   401 bad/missing X-Telegram-Bot-Api-Secret-Token   405 non-POST (Next.js default)
 *   413 body > 64 KB   400 not JSON   503 bot not configured
 *   200 processed / ignored / duplicate / Telegram send error (no point in Telegram retrying)
 *   500 infrastructure error (DB) -> Telegram retries; the de-dup row is rolled back first.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY = 64 * 1024;
const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function POST(req: Request) {
  if (!telegramConfigured()) return json({ ok: false, error: 'not_configured' }, 503);
  if (!validWebhookSecret(req.headers.get('x-telegram-bot-api-secret-token'))) return json({ ok: false, error: 'unauthorized' }, 401);
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return json({ ok: false, error: 'too_large' }, 413);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ ok: false, error: 'too_large' }, 413);
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return json({ ok: false, error: 'bad_json' }, 400); }

  const parsed = Update.safeParse(data);
  if (!parsed.success) return json({ ok: true, ignored: true }); // unsupported update shape: acknowledge, do nothing
  const upd = parsed.data;

  // De-duplicate: Telegram re-delivers an update until it gets a 2xx.
  const fresh = await query('INSERT INTO telegram_updates(update_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING update_id', [upd.update_id]);
  if (!fresh.length) return json({ ok: true, duplicate: true });
  if (Math.random() < 0.02) query(`DELETE FROM telegram_updates WHERE received_at < now() - interval '2 days'`).catch(() => {});

  try {
    const r = await handleUpdate(upd);
    return json({ ok: true, [r]: true });
  } catch (e) {
    if (e instanceof TelegramError) return json({ ok: true, send_failed: true }); // already logged without token
    console.error('[telegram webhook]', (e as Error).message);
    await query('DELETE FROM telegram_updates WHERE update_id=$1', [upd.update_id]).catch(() => {});
    return json({ ok: false, error: 'internal' }, 500);
  }
}
