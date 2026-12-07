import { NextResponse } from 'next/server';
import { HttpError } from './auth';

/** Membungkus route handler: menangkap error menjadi JSON {error}. */
export function handle(fn: () => Promise<any>) {
  return fn().then(
    out => (out instanceof Response ? out : NextResponse.json(out ?? { ok: true })),
    e => {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(e);
      return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
    }
  );
}
export async function body<T = any>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new HttpError(400, 'Permintaan tidak valid.'); }
}
