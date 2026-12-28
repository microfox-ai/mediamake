import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, clientIdOf } from '@/lib/writepad/http';
import { drafts } from '@/lib/writepad/browse';

type Params = { params: Promise<{ id: string }> };

/** /api/writepad/repos/[id]/drafts: every branch, its last revision and how far it is from the main one. */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { id } = await params;
    const { repo } = await repoFor(db, id, clientIdOf(req), 'read');
    return { drafts: await drafts(db, repo) };
  });
}
