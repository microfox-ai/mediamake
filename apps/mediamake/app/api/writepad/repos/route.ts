import { NextRequest } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { cleanRepoName, text } from '@/lib/writepad';
import { needsCloudPlan } from '@/lib/writepad/access';
import { answer, body, clientIdOf, fail } from '@/lib/writepad/http';
import { createRepo, ensureIndexes, reposFor } from '@/lib/writepad/store';

/**
 * /api/writepad/repos: Writepad projects connected to MediaMake (docs/cloud-api.md in the Writepad repo).
 * GET lists the ones the caller can open (GitHub: GET /user/repos); POST makes one in a space (POST /orgs/{org}/repos).
 */
export async function GET(req: NextRequest) {
  return answer(async () => {
    const clientId = clientIdOf(req);
    await needsCloudPlan(clientId);
    const db = await getDatabase();
    await ensureIndexes(db);
    return { repos: await reposFor(db, clientId) };
  });
}

export async function POST(req: NextRequest) {
  return answer(async () => {
    const clientId = clientIdOf(req);
    await needsCloudPlan(clientId);
    const input = await body(req);
    const name = cleanRepoName(input.name);
    if (!name) fail(400, 'bad_request', 'Give the repository a name (1 to 100 characters)');
    if (typeof input.spaceId !== 'string') fail(400, 'bad_request', 'Choose the space it goes in');
    const db = await getDatabase();
    await ensureIndexes(db);
    return createRepo(db, clientId, input.spaceId as string, name as string, text(input.description, 2000) ?? '');
  }, 201);
}
