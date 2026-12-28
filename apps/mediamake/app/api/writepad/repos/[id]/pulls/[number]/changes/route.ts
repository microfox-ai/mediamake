import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, clientIdOf } from '@/lib/writepad/http';
import { suggestionChanges } from '@/lib/writepad/browse';

type Params = { params: Promise<{ id: string; number: string }> };

/** /api/writepad/repos/[id]/pulls/[number]/changes: what a pull request changes, document by document. */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { id, number } = await params;
    const { repo } = await repoFor(db, id, clientIdOf(req), 'read');
    return suggestionChanges(db, repo, Number(number));
  });
}
