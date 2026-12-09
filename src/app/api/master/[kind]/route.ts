import { handle, body } from '../../../../server/api';
import { MasterBody } from '../../../../server/schemas';
import { HttpError, requireUser } from '../../../../server/auth';
import { masterCreate } from '../../../../server/actions';

type Ctx = { params: Promise<{ kind: string }> };
const kindOf = (k: string) => { if (k !== 'jenis' && k !== 'kurir') throw new HttpError(404, 'Data master tidak dikenal.'); return k as 'jenis' | 'kurir'; };
export const POST = (req: Request, ctx: Ctx) => handle(async () => { await requireUser(['admin']); return masterCreate(kindOf((await ctx.params).kind), await body(req, MasterBody)); });
