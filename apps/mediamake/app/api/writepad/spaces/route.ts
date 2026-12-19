import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { needsCloudPlan } from '@/lib/writepad/access';
import { answer, clientIdOf } from '@/lib/writepad/http';
import { spacesFor } from '@/lib/writepad/store';

/** GET /api/writepad/spaces: the spaces the caller can put a Writepad repository in (GitHub: GET /user/orgs). */
export async function GET(req: NextRequest) {
  return answer(async () => {
    const clientId = clientIdOf(req);
    await needsCloudPlan(clientId);
    return { spaces: await spacesFor(await getDatabase(), clientId) };
  });
}
