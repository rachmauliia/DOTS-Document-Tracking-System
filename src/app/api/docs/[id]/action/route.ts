import { handle, body, param } from '../../../../../server/api';
import { ActionBody, IdParam } from '../../../../../server/schemas';
import { requireUser } from '../../../../../server/auth';
import { runAction } from '../../../../../server/actions';

type Ctx = { params: Promise<{ id: string }> };
/** Body: { type: 'pickup'|'deliver'|'issue'|'confirm', ... }  Hak akses divalidasi ulang di server. */
export const POST = (req: Request, ctx: Ctx) => handle(async () => runAction(await requireUser(), param(IdParam, (await ctx.params).id), await body(req, ActionBody)));
