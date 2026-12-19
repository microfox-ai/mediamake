import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { repoFor } from '@/lib/writepad/access';
import { answer, body, clientIdOf } from '@/lib/writepad/http';
import { addCollaborator, listCollaborators, removeCollaborator } from '@/lib/writepad/store';

type Params = { params: Promise<{ id: string }> };

/** /api/writepad/repos/[id]/collaborators (GitHub: .../collaborators): direct shares with people, by email. */
export async function GET(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo } = await repoFor(db, (await params).id, clientIdOf(req), 'read');
    return listCollaborators(db, repo);
  });
}

export async function PUT(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const clientId = clientIdOf(req);
    const { repo } = await repoFor(db, (await params).id, clientId, 'admin');
    const input = await body(req);
    return addCollaborator(db, repo, clientId, input.email, input.role);
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  return answer(async () => {
    const db = await getDatabase();
    const { repo } = await repoFor(db, (await params).id, clientIdOf(req), 'admin');
    return removeCollaborator(db, repo, req.nextUrl.searchParams.get('id'));
  });
}
