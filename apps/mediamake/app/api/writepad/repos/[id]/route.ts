import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { cleanRepoName, text } from '@/lib/writepad';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf, fail } from '@/lib/writepad/http';
import { deleteRepo, repoView, updateRepo } from '@/lib/writepad/store';

type Params = { params: Promise<{ id: string }> };

/** /api/writepad/repos/[id] (GitHub: /repos/{owner}/{repo}): read; rename or describe (admins); delete (the space's owner). */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo, role } = await repoFor(db, (await params).id, clientIdOf(req), 'read');
    return repoView(db, repo, role);
  });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo, role } = await repoFor(db, (await params).id, clientIdOf(req), 'admin');
    const input = await body(req);
    const name = input.name === undefined ? undefined : cleanRepoName(input.name);
    if (name === null) fail(400, 'bad_request', 'The name must be 1 to 100 characters');
    const description = input.description === undefined ? undefined : (text(input.description, 2000) ?? '');
    return repoView(db, await updateRepo(db, repo, { name: name ?? undefined, description }), role);
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo } = await repoFor(db, (await params).id, clientIdOf(req), 'owner');
    await deleteRepo(db, repo);
    return { deleted: true };
  });
}
