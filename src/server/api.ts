import { NextResponse } from 'next/server';
import type { ZodType } from 'zod';
import { HttpError } from './auth';

/** Batas ukuran body (2 foto bukti ± 2,5 MB masing-masing). */
const MAX_BODY = 6 * 1024 * 1024;

/** Membungkus route handler: menangkap error menjadi JSON {error} tanpa membocorkan detail internal. */
export function handle(fn: () => Promise<any>) {
  return fn().then(
    out => (out instanceof Response ? out : NextResponse.json(out ?? { ok: true })),
    e => {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message, ...(e.extra || {}) }, { status: e.status });
      console.error(e);
      return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
    }
  );
}

/** Membaca body JSON; bila skema diberikan, divalidasi dengan Zod (field tak dikenal dibuang). */
export async function body<T = any>(req: Request, schema?: ZodType<T>): Promise<T> {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) throw new HttpError(413, 'Ukuran permintaan terlalu besar.');
  if (!(req.headers.get('content-type') || '').includes('application/json')) throw new HttpError(415, 'Permintaan harus berformat JSON.');
  let raw: unknown;
  try { raw = await req.json(); } catch { throw new HttpError(400, 'Permintaan tidak valid.'); }
  if (!schema) return raw as T;
  const r = schema.safeParse(raw);
  if (!r.success) {
    const msg = r.error.issues[0]?.message;
    throw new HttpError(400, msg && !/^(Expected|Invalid|Required|String must|Too (big|small)|Unrecognized)/.test(msg) ? msg : 'Data yang dikirim tidak valid.');
  }
  return r.data;
}

/** Validasi parameter URL. */
export function param(schema: ZodType<string>, v: string) {
  const r = schema.safeParse(v);
  if (!r.success) throw new HttpError(400, 'ID tidak valid.');
  return r.data;
}
