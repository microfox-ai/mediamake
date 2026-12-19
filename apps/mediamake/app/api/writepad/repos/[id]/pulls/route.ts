import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf } from '@/lib/writepad/http';
import { listPulls, openPull } from '@/lib/writepad/store';

type Params = { params: Promise<{ id: string }> };

/** /api/writepad/repos/[id]/pulls (GitHub: .../pulls): list (?state=open|closed|merged|all), open one. */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo } = await repoFor(db, (await params).id, clientIdOf(req), 'read');
    return listPulls(db, repo, req.nextUrl.searchParams.get('state'));
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const clientId = clientIdOf(req);
    const { repo } = await repoFor(db, (await params).id, clientId, 'write');
    return openPull(db, repo, clientId, await body(req));
  }, 201);
}
