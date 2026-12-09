import { handle, body } from '../../../../server/api';
import { requireUser } from '../../../../server/auth';
import { updateDoc, deleteDoc } from '../../../../server/actions';

type Ctx = { params: Promise<{ id: string }> };
export const PATCH = (req: Request, ctx: Ctx) => handle(async () => updateDoc(await requireUser(['admin']), (await ctx.params).id, await body(req)));
export const DELETE = (_: Request, ctx: Ctx) => handle(async () => deleteDoc(await requireUser(['admin']), (await ctx.params).id));
