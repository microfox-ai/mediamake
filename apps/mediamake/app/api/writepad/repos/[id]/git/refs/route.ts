import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf } from '@/lib/writepad/http';
import { createRef, deleteRef, listRefs, moveRef } from '@/lib/writepad/store';

type Params = { params: Promise<{ id: string }> };

/** /api/writepad/repos/[id]/git/refs (GitHub: .../git/refs/heads/*): list, create, move (compare-and-swap), delete. */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo } = await repoFor(db, (await params).id, clientIdOf(req), 'read');
    return { refs: await listRefs(db, String(repo._id)) };
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const clientId = clientIdOf(req);
    const { repo } = await repoFor(db, (await params).id, clientId, 'write');
    const input = await body(req);
    return createRef(db, repo, clientId, input.name, input.commit);
  }, 201);
}

export async function PATCH(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const clientId = clientIdOf(req);
    const { repo } = await repoFor(db, (await params).id, clientId, 'write');
    const input = await body(req);
    return moveRef(db, repo, clientId, { name: input.name, old: input.old, new: input.new, force: input.force });
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo } = await repoFor(db, (await params).id, clientIdOf(req), 'write');
    return deleteRef(db, repo, req.nextUrl.searchParams.get('name'));
  });
}
