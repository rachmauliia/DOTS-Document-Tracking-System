import { handle, body, param } from '../../../../../server/api';
import { IdParam, MasterBody } from '../../../../../server/schemas';
import { HttpError, requireUser } from '../../../../../server/auth';
import { masterUpdate, masterDelete } from '../../../../../server/actions';

type Ctx = { params: Promise<{ kind: string; id: string }> };
const kindOf = (k: string) => { if (k !== 'jenis' && k !== 'kurir') throw new HttpError(404, 'Data master tidak dikenal.'); return k as 'jenis' | 'kurir'; };
export const PATCH = (req: Request, ctx: Ctx) => handle(async () => { await requireUser(['admin']); const p = await ctx.params; return masterUpdate(kindOf(p.kind), param(IdParam, p.id), await body(req, MasterBody)); });
export const DELETE = (_: Request, ctx: Ctx) => handle(async () => { await requireUser(['admin']); const p = await ctx.params; return masterDelete(kindOf(p.kind), param(IdParam, p.id)); });
