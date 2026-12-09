import { z } from 'zod';

/* Skema validasi body request (Zod). Validasi bisnis lanjutan tetap di src/server/actions.ts. */

const str = (max: number) => z.string().trim().max(max);
const dataImage = z.string().max(2_500_000).regex(/^data:image\/(jpeg|png|webp);base64,/, 'Format gambar tidak valid.');

export const LoginBody = z.object({
  tipe: z.enum(['TKO', 'TKNO']),
  user: str(64).min(1, 'Username wajib diisi.'),
  pass: z.string().min(1, 'Password wajib diisi.').max(200),
});

export const OtpBody = z.object({ code: z.string().max(12) });

export const NotifBody = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ id: z.uuid() }),
]);

export const DocBody = z.object({
  nama: str(200),
  jenisId: str(12),
  tipe: z.enum(['Umum', 'Rahasia']),
  pengirim: str(200),
  penerima: str(200),
  catatan: str(1000).optional().default(''),
  metode: z.enum(['QR', 'Manual']).optional().default('Manual'),
  qr: str(64).optional().default(''),
});

export const ActionBody = z.discriminatedUnion('type', [
  z.object({ type: z.literal('pickup'), kurirId: str(12) }),
  z.object({ type: z.literal('deliver'), foto: dataImage, wajah: dataImage.nullable().optional(), qr: str(64).nullable().optional() }),
  z.object({ type: z.literal('issue'), alasan: str(500) }),
  z.object({ type: z.literal('confirm') }),
]);

export const MasterBody = z.object({
  id: str(12).optional(),
  nama: str(120),
  hp: str(30).optional().default(''),
});

/** ID dokumen / master pada URL. */
export const IdParam = z.string().regex(/^[A-Za-z0-9-]{1,40}$/, 'ID tidak valid.');
