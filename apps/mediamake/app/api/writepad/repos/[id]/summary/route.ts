import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, clientIdOf } from '@/lib/writepad/http';
import { summary } from '@/lib/writepad/browse';
import { repoView } from '@/lib/writepad/store';

type Params = { params: Promise<{ id: string }> };

/** /api/writepad/repos/[id]/summary: the project with what its tabs count, for its page (/app/writepad/[id]). */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { id } = await params;
    const { repo, role } = await repoFor(db, id, clientIdOf(req), 'read');
    return summary(db, repo, await repoView(db, repo, role));
  });
}
