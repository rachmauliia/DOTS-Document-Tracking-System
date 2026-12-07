import { handle } from '../../../server/api';
import { HttpError, requireUser } from '../../../server/auth';
import { tx } from '../../../server/db';
import { resetAndSeed } from '../../../server/seed';

export const POST = () => handle(async () => {
  await requireUser(['admin']);
  if (process.env.ALLOW_RESET === 'false') throw new HttpError(403, 'Reset simulasi dinonaktifkan (ALLOW_RESET=false).');
  await tx(c => resetAndSeed(c));
  return { ok: true };
});
