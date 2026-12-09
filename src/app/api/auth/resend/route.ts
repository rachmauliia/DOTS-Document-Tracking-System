import { handle } from '../../../../server/api';
import { HttpError } from '../../../../server/auth';
import { MAX_SENDS, RESEND_COOLDOWN_SEC, readChallenge, sendSupabaseOtp, takeResend } from '../../../../server/otp';
import { clientIp, hit } from '../../../../server/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Resend: 60 s cooldown and max 3 sends per challenge (atomic in DB). Supabase invalidates the previous OTP. */
export const POST = (req: Request) => handle(async () => {
  const c = await readChallenge();
  if (!c) throw new HttpError(410, 'Sesi verifikasi berakhir. Silakan login ulang.', { restart: true });
  const ip = await hit('resend-ip:' + clientIp(req), 10, 600);
  if (!ip.ok) throw new HttpError(429, 'Terlalu sering meminta kode. Coba lagi dalam ' + ip.retryAfter + ' detik.');
  if (c.sends >= MAX_SENDS) throw new HttpError(429, 'Batas kirim ulang tercapai. Silakan login ulang.', { restart: true });
  if (c.wait > 0) throw new HttpError(429, 'Tunggu ' + c.wait + ' detik sebelum meminta kode baru.', { retryAfter: c.wait });
  if (!(await takeResend(c.id_hash))) throw new HttpError(429, 'Tunggu sebentar sebelum meminta kode baru.');
  await sendSupabaseOtp(c.phone);
  return { ok: true, channel: 'telegram', cooldown: RESEND_COOLDOWN_SEC };
});
