import { handle, body, param } from '../../../../server/api';
import { DocBody, IdParam } from '../../../../server/schemas';
import { requireUser } from '../../../../server/auth';
import { updateDoc, deleteDoc } from '../../../../server/actions';

type Ctx = { params: Promise<{ id: string }> };
export const PATCH = (req: Request, ctx: Ctx) => handle(async () => updateDoc(await requireUser(['admin']), param(IdParam, (await ctx.params).id), await body(req, DocBody) as Parameters<typeof updateDoc>[2]));
export const DELETE = (_: Request, ctx: Ctx) => handle(async () => deleteDoc(await requireUser(['admin']), param(IdParam, (await ctx.params).id)));
