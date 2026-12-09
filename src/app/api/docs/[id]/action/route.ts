import { handle, body } from '../../../../../server/api';
import { requireUser } from '../../../../../server/auth';
import { runAction } from '../../../../../server/actions';

type Ctx = { params: Promise<{ id: string }> };
/** Body: { type: 'pickup'|'deliver'|'issue'|'confirm', ... }  Hak akses divalidasi ulang di server. */
export const POST = (req: Request, ctx: Ctx) => handle(async () => runAction(await requireUser(), (await ctx.params).id, await body(req)));
