import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf } from '@/lib/writepad/http';
import { objectLinks } from '@/lib/writepad/store';

/** POST /api/writepad/repos/[id]/git/objects/read { sha256s }: signed GET links for files' contents (fetch, clone). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo } = await repoFor(db, (await params).id, clientIdOf(req), 'read');
    return objectLinks(db, repo, (await body(req)).sha256s);
  });
}
