import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf } from '@/lib/writepad/http';
import { missingObjects } from '@/lib/writepad/store';

/**
 * POST /api/writepad/repos/[id]/git/objects { objects: [{ sha256, size }] }: which of these files' contents the
 * repository lacks, each with a signed PUT link (the first step of a push, as ProjectSync uploads).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo } = await repoFor(db, (await params).id, clientIdOf(req), 'write');
    return missingObjects(db, repo, (await body(req)).objects);
  });
}
