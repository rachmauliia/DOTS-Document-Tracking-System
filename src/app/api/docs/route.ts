import { handle, body } from '../../../server/api';
import { DocBody } from '../../../server/schemas';
import { requireUser } from '../../../server/auth';
import { createDoc } from '../../../server/actions';

export const POST = (req: Request) => handle(async () => createDoc(await requireUser(['admin']), await body(req, DocBody) as Parameters<typeof createDoc>[1]));
