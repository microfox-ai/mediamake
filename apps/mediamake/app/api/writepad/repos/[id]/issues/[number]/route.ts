import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf } from '@/lib/writepad/http';
import { actOnIssue, readIssue } from '@/lib/writepad/store';

type Params = { params: Promise<{ id: string; number: string }> };

/** /api/writepad/repos/[id]/issues/[number]: read one; PATCH { action } comments, closes, reopens or edits it. */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { id, number } = await params;
    const clientId = clientIdOf(req);
    const { repo } = await repoFor(db, id, clientId, 'read');
    return readIssue(db, repo, clientId, Number(number));
  });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { id, number } = await params;
    const clientId = clientIdOf(req);
    // reading is enough to comment; each action checks its own role (lib/writepad issueActionProblem)
    const { repo, role } = await repoFor(db, id, clientId, 'read');
    return actOnIssue(db, repo, role, clientId, Number(number), await body(req));
  });
}
