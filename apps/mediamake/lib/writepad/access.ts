import { ObjectId, type Db } from 'mongodb';
import { canUseCloudProjects, getViewerTier } from '@/lib/access';
import { getProjectRole } from '@/lib/editor/project-access';
import { allows, COLLECTIONS, higherRole, type Need, type RepoRole } from '.';
import { fail } from './http';
import type { RepoDoc } from './store';

/** Cloud repositories follow MediaMake's cloud-project rule: Plus and above (off in `next dev`, as ProjectSync's). */
export async function needsCloudPlan(clientId: string) {
  if (process.env.NODE_ENV === 'development') return;
  const tier = await getViewerTier({ clientId });
  if (!canUseCloudProjects(tier)) {
    fail(403, 'plan', 'Syncing projects with MediaMake needs a Plus membership or above. Writing on your computer needs none.');
  }
}

/** A person's role on a repository: the higher of their role in its space and their direct share. */
export async function roleOn(db: Db, repo: RepoDoc, clientId: string): Promise<RepoRole | null> {
  const spaceRole = await getProjectRole(db, repo.spaceId, clientId);
  const shared = repo.collaborators?.find(c => c.clientId === clientId)?.role ?? null;
  return higherRole(spaceRole, shared);
}

const WHY: Record<Need, string> = {
  read: 'You cannot open this repository',
  write: 'You can only read this repository: an editor or admin can push, make branches and merge',
  admin: "Only the repository's admins can do that",
  owner: "Only the space's owner can delete the repository",
};

/** The repository and the caller's role on it, if they may do `need`; else the error to answer. */
export async function repoFor(db: Db, repoId: string, clientId: string, need: Need): Promise<{ repo: RepoDoc; role: RepoRole }> {
  await needsCloudPlan(clientId);
  if (!ObjectId.isValid(repoId)) fail(404, 'no_repo', 'There is no such repository');
  const repo = await db.collection<RepoDoc>(COLLECTIONS.repos).findOne({ _id: new ObjectId(repoId), deletedAt: { $exists: false } });
  if (!repo) return fail(404, 'no_repo', 'There is no such repository');
  const role = await roleOn(db, repo, clientId);
  // someone who can't see a repository isn't told it exists
  if (!role) return fail(404, 'no_repo', 'There is no such repository');
  if (!allows(role, need)) fail(403, 'forbidden', WHY[need]);
  return { repo, role: role as RepoRole };
}
