import { handle, body } from '../../../../server/api';
import { HttpError, requireUser } from '../../../../server/auth';
import { masterCreate } from '../../../../server/actions';

type Ctx = { params: Promise<{ kind: string }> };
const kindOf = (k: string) => { if (k !== 'jenis' && k !== 'kurir' && k !== 'dept') throw new HttpError(404, 'Data master tidak dikenal.'); return k as 'jenis' | 'kurir' | 'dept'; };
export const POST = (req: Request, ctx: Ctx) => handle(async () => { await requireUser(['admin']); return masterCreate(kindOf((await ctx.params).kind), await body(req)); });
