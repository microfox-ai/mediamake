import type { Db } from 'mongodb';
import { githubConfigured, repoPeople } from '@/lib/space/github';
import { githubGrants } from '@/lib/space/github-store';
import { projectSpaceId, type SpaceRecord } from '@/lib/space/space';
import { findProject, opensCloudProjects, person, usersOf, type ProjectDoc } from './access-store';
import { peopleAcross, personSteps, repoStanding, type PeopleProject, type PeopleView, type PersonRow } from './people';

/**
 * The facts behind each person's steps (./people): the project documents,
 * the accounts (a GitHub account linked or not), the computers that reported
 * each project's space, and, with the owner's GitHub connection, who is on
 * each project's repo and who is invited. A token never leaves this file's
 * calls; only logins are compared, and only a yes or no goes out.
 */

type SpaceLite = Pick<SpaceRecord, 'id' | 'repo'> & {
  devices?: { clientId: string }[];
};

const projectsOwnedBy = (db: Db, clientId: string) =>
  db
    .collection<ProjectDoc>('projects')
    .find({
      clientId,
      personal: { $ne: true },
      deletedAt: { $exists: false },
    } as never)
    .toArray();

/** Each project's space: its repo, and whose computers have it. */
async function spacesOf(db: Db, ids: string[]): Promise<Map<string, SpaceLite>> {
  if (!ids.length) return new Map();
  const docs = await db
    .collection<SpaceLite>('spaces')
    .find({ id: { $in: ids.map(projectSpaceId) } }, { projection: { _id: 0, id: 1, repo: 1, 'devices.clientId': 1 } })
    .toArray()
    .catch(() => [] as SpaceLite[]);
  return new Map(docs.map(doc => [doc.id.slice('project:'.length), doc]));
}

/** Who is on each repo, asked with the owner's GitHub connection: null for a repo it can't ask about. */
async function reposPeople(grant: { login: string; token: string } | null, spaces: Map<string, SpaceLite>, ids: string[]) {
  const answers = new Map<string, { on: string[]; invited: string[] } | 'no-repo' | null>();
  await Promise.all(
    ids.map(async id => {
      const repo = spaces.get(id)?.repo;
      if (!repo) return answers.set(id, 'no-repo');
      if (!grant || repo.split('/')[0].toLowerCase() !== grant.login.toLowerCase()) return answers.set(id, null);
      answers.set(id, await repoPeople(grant.token, repo).catch(() => null));
    }),
  );
  return answers;
}

async function grantOf(ownerId: string) {
  if (!githubConfigured())
    return {
      grant: null,
      status: { connected: false } as { connected: boolean; login?: string },
    };
  try {
    const [grant, status] = await Promise.all([githubGrants.use(ownerId), githubGrants.status(ownerId)]);
    return { grant, status };
  } catch (error) {
    console.error('[projects] Could not read the GitHub connection:', error instanceof Error ? error.message : 'error');
    return { grant: null, status: { connected: false } };
  }
}

/**
 * The People view. Without a project: everyone on the projects `clientId` owns.
 * With one they own: the people on it, each with their place on the owner's other projects.
 * With one they are a member of: only their own steps there. Null when they are on neither.
 */
export async function peopleAccessView(db: Db, clientId: string, projectId?: string): Promise<PeopleView | null> {
  let owned: ProjectDoc[];
  let focus: ProjectDoc[];
  let ownerMode = true;
  if (projectId) {
    // the owner's projects are read beside the project, in case the caller owns it
    const [project, mine] = await Promise.all([findProject(db, projectId), projectsOwnedBy(db, clientId)]);
    if (!project || project.personal || (project as { deletedAt?: unknown }).deletedAt) return null;
    if (project.clientId === clientId) {
      owned = mine;
      focus = [project];
    } else if ((project.sharedWith ?? []).some(member => member.clientId === clientId)) {
      owned = [project];
      focus = [project];
      ownerMode = false;
    } else return null;
  } else {
    owned = await projectsOwnedBy(db, clientId);
    focus = owned;
  }
  const ownerId = ownerMode ? clientId : (focus[0].clientId ?? '');

  // the people to show: everyone on the focused projects (a member: only themselves), and their place on every owned one
  const shown = new Set(ownerMode ? focus.flatMap(project => (project.sharedWith ?? []).map(member => member.clientId)) : [clientId]);
  const relevant = owned.filter(project => (project.sharedWith ?? []).some(member => shown.has(member.clientId)) || (!!projectId && focus.includes(project)));
  const ids = relevant.map(project => project._id.toString());

  const opening = Promise.all([...shown].map(async id => [id, await opensCloudProjects(id)] as const)).then(found => new Map(found));
  const [users, spaces, { grant, status }] = await Promise.all([usersOf(db, [ownerId, ...shown]), spacesOf(db, ids), grantOf(ownerId)]);
  const [repos, opens] = await Promise.all([reposPeople(grant, spaces, ids), opening]);

  const projectOf = (doc: ProjectDoc): PeopleProject => {
    const id = doc._id.toString();
    const repo = spaces.get(id)?.repo;
    return { id, name: doc.displayName, ...(repo && { repo }) };
  };

  const entries: Parameters<typeof peopleAcross>[0] = [];
  for (const doc of relevant) {
    const project = projectOf(doc);
    const devices = new Set((spaces.get(project.id)?.devices ?? []).map(device => device.clientId));
    for (const member of doc.sharedWith ?? []) {
      if (!shown.has(member.clientId)) continue;
      const user = users.get(member.clientId);
      entries.push({
        project,
        person: person(member.clientId, user, true),
        github: !!user?.githubLogin,
        access: {
          role: member.role,
          addedAt: member.addedAt,
          steps: personSteps({
            canOpen: opens.get(member.clientId),
            github: !!user?.githubLogin,
            repo: repoStanding(user?.githubLogin, repos.get(project.id) ?? null),
            joined: devices.has(member.clientId),
          }),
        },
      });
    }
    // invites by email, on the focused projects: the owner's to see
    if (ownerMode && focus.includes(doc)) {
      for (const invite of doc.invites ?? []) {
        entries.push({
          project,
          person: {
            clientId: `email:${invite.email}`,
            name: invite.email,
            email: invite.email,
          },
          pendingSignUp: true,
          access: {
            role: invite.role,
            addedAt: invite.invitedAt,
            steps: personSteps({
              pendingSignUp: true,
              github: false,
              repo: 'unknown',
              joined: false,
            }),
          },
        });
      }
    }
  }
  const people: PersonRow[] = peopleAcross(entries);
  const owner = users.get(ownerId);

  return {
    me: clientId,
    owner: ownerMode,
    ownerName: person(ownerId, owner, false).name,
    projects: (ownerMode ? owned : focus).map(projectOf).sort((a, b) => a.name.localeCompare(b.name)),
    people,
    // the owner's GitHub login is theirs to see
    github: {
      available: githubConfigured(),
      connected: status.connected,
      ...(ownerMode && status.login && { login: status.login }),
    },
  };
}
