import { handle } from '../../../server/api';
import { requireUser } from '../../../server/auth';
import { loadState } from '../../../server/state';

export const dynamic = 'force-dynamic';
export const GET = () => handle(async () => loadState(await requireUser()));
