import 'server-only';
import { timingSafeEqual } from 'node:crypto';

/**
 * Reusable Telegram Bot API client (official HTTPS Bot API).
 * - Token read from TELEGRAM_BOT_TOKEN (server env only, never NEXT_PUBLIC_).
 * - Timeout on every call; the token is never logged (errors log method + description only).
 */
const TOKEN_RE = /^\d{5,}:[A-Za-z0-9_-]{30,}$/;
const SECRET_RE = /^[A-Za-z0-9_-]{32,256}$/;
const TIMEOUT_MS = 8000;

/** Test hook: lets the e2e suite point at a mock server. Never set in Vercel. */
const apiBase = () => process.env.TELEGRAM_API_BASE || 'https://api.telegram.org';

export function botUsername(): string {
  return (process.env.TELEGRAM_BOT_USERNAME || 'DOTS_Verification_Bot').replace(/^@/, '');
}

export function telegramConfigured(): boolean {
  const t = process.env.TELEGRAM_BOT_TOKEN || '', s = process.env.TELEGRAM_WEBHOOK_SECRET || '';
  return TOKEN_RE.test(t) && SECRET_RE.test(s);
}

export class TelegramError extends Error {
  constructor(public method: string, public status: number, public description: string, public retryAfter?: number) {
    super(`Telegram ${method} failed (${status}): ${description}`);
  }
}

export async function tgCall<T = any>(method: string, body: Record<string, unknown> = {}): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN || '';
  if (!TOKEN_RE.test(token)) throw new TelegramError(method, 0, 'TELEGRAM_BOT_TOKEN missing or malformed');
  if (!/^[a-zA-Z]+$/.test(method)) throw new TelegramError(method, 0, 'invalid method');
  let r: Response;
  try {
    r = await fetch(`${apiBase()}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const msg = (e as Error).name === 'TimeoutError' ? 'timeout' : 'network error';
    console.error('[telegram]', method, msg);
    throw new TelegramError(method, 0, msg);
  }
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) {
    const desc = String(j.description || 'unknown error').slice(0, 200);
    console.error('[telegram]', method, r.status, desc);
    throw new TelegramError(method, r.status, desc, j.parameters?.retry_after);
  }
  return j.result as T;
}

export type SendOpts = { replyMarkup?: unknown; protect?: boolean };

/** sendMessage with HTML parse mode. Callers must escape user-provided text with esc(). */
export function sendMessage(chatId: number | string, html: string, o: SendOpts = {}) {
  return tgCall('sendMessage', {
    chat_id: chatId,
    text: html,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(o.protect ? { protect_content: true } : {}),
    ...(o.replyMarkup ? { reply_markup: o.replyMarkup } : {}),
  });
}

export const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Constant-time comparison of the X-Telegram-Bot-Api-Secret-Token header. */
export function validWebhookSecret(header: string | null): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET || '';
  if (!SECRET_RE.test(expected) || !header) return false;
  const a = Buffer.from(header), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** getWebhookInfo, with the URL reduced to origin+path (never echo query strings). */
export async function webhookInfo() {
  const i: any = await tgCall('getWebhookInfo');
  let url = '';
  try { if (i.url) { const u = new URL(i.url); url = u.origin + u.pathname; } } catch { /* ignore */ }
  return {
    url,
    pending_update_count: i.pending_update_count ?? 0,
    last_error_date: i.last_error_date ? new Date(i.last_error_date * 1000).toISOString() : null,
    last_error_message: i.last_error_message ?? null,
    max_connections: i.max_connections ?? null,
    allowed_updates: i.allowed_updates ?? null,
    has_custom_certificate: !!i.has_custom_certificate,
  };
}
