import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf } from '@/lib/writepad/http';
import { listIssues, openIssue } from '@/lib/writepad/store';

type Params = { params: Promise<{ id: string }> };

/** /api/writepad/repos/[id]/issues (GitHub: .../issues; the pages call them notes): list (?state=open|closed|all), open one. */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const clientId = clientIdOf(req);
    const { repo } = await repoFor(db, (await params).id, clientId, 'read');
    return listIssues(db, repo, clientId, req.nextUrl.searchParams.get('state'));
  });
}

/** Anyone who can read the project may open one, as on GitHub. */
export async function POST(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const clientId = clientIdOf(req);
    const { repo } = await repoFor(db, (await params).id, clientId, 'read');
    return openIssue(db, repo, clientId, await body(req));
  }, 201);
}
