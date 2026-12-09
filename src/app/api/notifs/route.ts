import { handle, body } from '../../../server/api';
import { NotifBody } from '../../../server/schemas';
import { requireUser } from '../../../server/auth';
import { query } from '../../../server/db';

/** Body: { id } menandai satu notifikasi dibaca, atau { all: true } menandai semuanya. */
export const POST = (req: Request) => handle(async () => {
  const me = await requireUser();
  const b = await body(req, NotifBody) as { id?: string; all?: boolean };
  if (b.all) await query('UPDATE notifications SET read=true WHERE user_id=$1', [me.id]);
  else if (b.id) await query('UPDATE notifications SET read=true WHERE id=$1 AND user_id=$2', [b.id, me.id]);
  return { ok: true };
});
