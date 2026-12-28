import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, clientIdOf } from '@/lib/writepad/http';
import { browse } from '@/lib/writepad/browse';

type Params = { params: Promise<{ id: string }> };

/** /api/writepad/repos/[id]/browse?draft=: a draft's files, each with the revision that last changed it. */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { id } = await params;
    const { repo } = await repoFor(db, id, clientIdOf(req), 'read');
    return browse(db, repo, req.nextUrl.searchParams.get('draft'));
  });
}
