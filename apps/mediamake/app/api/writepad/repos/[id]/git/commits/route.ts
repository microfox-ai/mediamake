import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf } from '@/lib/writepad/http';
import { commitsAfter, pushCommits } from '@/lib/writepad/store';

type Params = { params: Promise<{ id: string }> };

/** GET ?after=<seq>&limit=<n>: commits pushed after `seq`, oldest first (fetch and clone page through them). */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo } = await repoFor(db, (await params).id, clientIdOf(req), 'read');
    const q = req.nextUrl.searchParams;
    return commitsAfter(db, repo, Math.max(0, Number(q.get('after')) || 0), Number(q.get('limit')) || 0);
  });
}

/** POST { commits }: a push's commits, parents first; each is checked against its id, parents and uploaded files. */
export async function POST(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const clientId = clientIdOf(req);
    const { repo } = await repoFor(db, (await params).id, clientId, 'write');
    return pushCommits(db, repo, clientId, (await body(req)).commits);
  });
}
