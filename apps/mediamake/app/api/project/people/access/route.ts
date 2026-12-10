import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { findProject } from '@/lib/projects/access-store';
import { peopleAccessView } from '@/lib/projects/people-store';
import { githubAfterAdd } from '@/lib/space/github-store';

/**
 * Who can open what, and what each person still has to do (lib/projects/people).
 * Behind the middleware, so x-client-id is the caller.
 *
 * GET  ?projectId=   without it: everyone on the projects the caller owns (the People view of
 *                    /app/spaces). With a project they own: its people, each with their place on
 *                    the owner's other projects. With one they are a member of: their own steps only.
 * POST { projectId, clientId }   the owner sends a member's invitation to the project's repo on
 *                    GitHub now, with their GitHub connection (made when the member linked GitHub
 *                    after they were added). `github` says how it went (lib/space/github's GithubShare).
 */

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

export async function GET(req: NextRequest) {
  const clientId = req.headers.get('x-client-id');
  if (!clientId) return json({ error: 'Sign in first' }, 401);
  const projectId = new URL(req.url).searchParams.get('projectId') ?? undefined;
  try {
    const view = await peopleAccessView(await getDatabase(), clientId, projectId);
    return view ? json(view) : json({ error: 'Project not found or access denied' }, 404);
  } catch (error) {
    console.error('[projects] Could not read who has access:', error instanceof Error ? error.message : 'error');
    return json({ error: 'Could not read who has access' }, 503);
  }
}

export async function POST(req: NextRequest) {
  const clientId = req.headers.get('x-client-id');
  if (!clientId) return json({ error: 'Sign in first' }, 401);
  const { projectId, clientId: memberId } = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (typeof projectId !== 'string' || typeof memberId !== 'string' || !projectId || !memberId) return json({ error: 'projectId and clientId are required' }, 400);
  const db = await getDatabase();
  const project = await findProject(db, projectId);
  if (!project || project.clientId !== clientId) return json({ error: "Only the project's owner invites to its repo" }, 403);
  const member = (project.sharedWith ?? []).find(each => each.clientId === memberId);
  if (!member) return json({ error: 'They are not on this project' }, 404);
  const github = await githubAfterAdd({ id: projectId, name: project.displayName }, clientId, { clientId: member.clientId, role: member.role });
  return json({ github });
}
