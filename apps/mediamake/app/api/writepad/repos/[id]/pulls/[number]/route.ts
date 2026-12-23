import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf } from '@/lib/writepad/http';
import { actOnPull, readPull } from '@/lib/writepad/store';

type Params = { params: Promise<{ id: string; number: string }> };

/** /api/writepad/repos/[id]/pulls/[number]: read one; PATCH { action } comments, reviews, closes or records its merge. */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { id, number } = await params;
    const { repo } = await repoFor(db, id, clientIdOf(req), 'read');
    return readPull(db, repo, Number(number));
  });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { id, number } = await params;
    const clientId = clientIdOf(req);
    // reading is enough to comment; each action checks its own role (lib/writepad pullActionProblem)
    const { repo, role } = await repoFor(db, id, clientId, 'read');
    return actOnPull(db, repo, role, clientId, Number(number), await body(req));
  });
}
