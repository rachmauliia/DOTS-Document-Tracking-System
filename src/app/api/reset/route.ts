import { handle } from '../../../server/api';
import { HttpError, requireUser } from '../../../server/auth';
import { tx } from '../../../server/db';
import { resetAndSeed } from '../../../server/seed';

export const POST = () => handle(async () => {
  await requireUser(['admin']);
  // Default MATI: reset menghapus seluruh data, jadi harus diaktifkan eksplisit dengan ALLOW_RESET=true.
  if (process.env.ALLOW_RESET !== 'true') throw new HttpError(403, 'Reset simulasi dinonaktifkan (set ALLOW_RESET=true untuk mengaktifkan).');
  await tx(c => resetAndSeed(c));
  return { ok: true };
});
