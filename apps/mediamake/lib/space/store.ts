import { brandMarks, type BrandKit, type BrandMarks } from '@/lib/brand-kit';
import { spaceMarks } from '@/lib/projects/picture';
import type { Db } from 'mongodb';
import type { ProjectRole } from '@/lib/editor/project-access';
import type { User } from '@/lib/auth/users';
import { getDatabase } from '../mongodb';
import {
  projectSpaceId,
  spaceItemKey,
  spaceCodeView,
  spaceView,
  userSpaceId,
  type ProjectSpaceView,
  type SpaceCodeView,
  type SpaceChange,
  type SpaceItemRecord,
  type SpaceRecord,
  type SpaceState,
  type SpaceView,
} from './space';
import type { LinkedItemView } from './links';

/**
 * Spaces in MongoDB (see ./space for what they are):
 * - `spaces`: one document per space, `{ id, repo, connectedAt, updatedAt,
 *   devices: [{ key, clientId, label, branch, commit, commitAt, pushed, ahead, history, reportedAt }],
 *   code: { files, truncated, readme, commits, device } }`. Lists leave out code and history: only the
 *   space's own page reads them.
 *   `id` is `user:<clientId>` or `project:<projectId>`.
 * - `space_items`: one document per item, `{ space, kind, name, title,
 *   summary, version, media, needs, readme: { text, pictures: [{ path, sha256, type, bytes }] },
 *   devices: [{ device, version, changed }], createdAt, updatedAt }`. Lists leave out the README's text
 *   and pictures: its dialog reads them (itemReadme). The pictures themselves are in ./readme-files.
 */
const COL = { spaces: 'spaces', items: 'space_items' } as const;

let indexed: Promise<unknown> | null = null;
/** Creates the indexes spaces rely on, once per server. Safe to run repeatedly. */
export function ensureSpaceIndexes() {
  indexed ??= (async () => {
    const db = await getDatabase();
    await db.collection(COL.spaces).createIndex({ id: 1 }, { unique: true });
    await db.collection(COL.items).createIndex({ space: 1, kind: 1, name: 1 }, { unique: true });
  })().catch(error => {
    indexed = null;
    throw error;
  });
  return indexed;
}

const noId = { projection: { _id: 0 } } as const;
/** An item as lists show it: everything but its README's text and pictures (an empty `readme` says it has one). */
const LIST_ITEM = { _id: 0, 'readme.text': 0, 'readme.pictures': 0 } as const;
/** GitHub's names don't tell upper from lower case. */
const SAME_NAME = { locale: 'en', strength: 2 } as const;

/** A project the account is on, as spaces need it. */
export interface MemberProject {
  id: string;
  name: string;
  role: ProjectRole;
  /** Everyone on it, the owner first. */
  people: { clientId: string; role: ProjectRole }[];
  /** Its logo, favicon and banner, from its brand kit. */
  brand?: BrandMarks;
}

/** What a project's logo, favicon and banner are read from: never the whole kit. */
const BRAND = { 'brandKit.assets': 1, 'brandKit.logo': 1, picture: 1 } as const;

interface ProjectDocLite {
  _id: string | { toString(): string };
  clientId?: string;
  displayName?: string;
  sharedWith?: { clientId: string; role: 'admin' | 'editor' | 'viewer' }[];
  brandKit?: Pick<BrandKit, 'assets' | 'logo'>;
  /** The picture chosen in its Settings tab. */
  picture?: string;
}

/** The projects an account owns or was given. Its personal space's own project (lib/projects/personal) is not one of them. */
export async function projectsOf(db: Db, clientId: string): Promise<MemberProject[]> {
  const docs = await db
    .collection<ProjectDocLite>('projects')
    .find({ $or: [{ clientId }, { 'sharedWith.clientId': clientId }], deletedAt: { $exists: false }, personal: { $ne: true } } as never, { projection: { clientId: 1, displayName: 1, sharedWith: 1, ...BRAND } })
    .toArray();
  return docs
    .map(doc => ({
      id: String(doc._id),
      name: doc.displayName ?? 'Project',
      ...(spaceMarks(brandMarks(doc.brandKit), doc.picture) && { brand: spaceMarks(brandMarks(doc.brandKit), doc.picture) }),
      role: (doc.clientId === clientId ? 'owner' : ((doc.sharedWith ?? []).find(member => member.clientId === clientId)?.role ?? 'viewer')) as ProjectRole,
      people: [
        ...(doc.clientId ? [{ clientId: doc.clientId, role: 'owner' as ProjectRole }] : []),
        ...(doc.sharedWith ?? []).filter(member => member.clientId && member.clientId !== doc.clientId).map(member => ({ clientId: member.clientId, role: member.role as ProjectRole })),
      ],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Names and GitHub logins of some accounts. One without a user record is absent. */
export async function peopleOf(db: Db, clientIds: string[]): Promise<Map<string, { name: string; githubLogin?: string }>> {
  const ids = [...new Set(clientIds)];
  if (!ids.length) return new Map();
  const users = await db.collection<User>('users').find({ clientId: { $in: ids } }, { projection: { _id: 0, clientId: 1, name: 1, githubLogin: 1, email: 1 } }).toArray();
  return new Map(users.map(user => [user.clientId, { name: user.name || user.githubLogin || user.email?.split('@')[0] || 'A member', ...(user.githubLogin && { githubLogin: user.githubLogin }) }]));
}

/** Everything an account's spaces show: its own, and one per project it is on. */
export interface MySpaces {
  mine: SpaceView | null;
  /** The project that keeps the personal space's files (brand kits, productions, media), once it exists. */
  personalProjectId?: string;
  /** The personal space's logo, favicon and banner, from that project's brand kit. */
  personalBrand?: BrandMarks;
  projects: (ProjectSpaceView & {
    /** For the people who may change the project: who to invite to the repo, by GitHub login. */
    members?: { name: string; githubLogin?: string; role: ProjectRole; you?: boolean }[];
  })[];
  /** The linked items (./links) the account owns or may use: through a project they are linked to, or by name. Set by ./links-store's allSpaces. */
  linked?: LinkedItemView[];
}

export const spaceDB = {
  /** One space and its items, or `{ space: null, items: [] }`. */
  async stateOf(spaceId: string): Promise<SpaceState> {
    const db = await getDatabase();
    const [space, items] = await Promise.all([
      db.collection<SpaceRecord>(COL.spaces).findOne({ id: spaceId }, noId),
      db.collection<SpaceItemRecord>(COL.items).find({ space: spaceId }, noId).toArray(),
    ]);
    return { space: space as SpaceRecord | null, items: items as SpaceItemRecord[] };
  },

  /** One item's README as its space last reported it, or null. Who may read it is the caller's to check. */
  async itemReadme(spaceId: string, kind: string, name: string): Promise<SpaceItemRecord['readme'] | null> {
    const db = await getDatabase();
    const item = await db.collection<SpaceItemRecord>(COL.items).findOne({ space: spaceId, kind: kind as SpaceItemRecord['kind'], name }, { projection: { _id: 0, readme: 1 } });
    return item?.readme ?? null;
  },

  /** Saves what a report changed. */
  async save(before: SpaceState, change: SpaceChange): Promise<void> {
    await ensureSpaceIndexes();
    const db = await getDatabase();
    const spaceId = change.space.id;
    await db.collection<SpaceRecord>(COL.spaces).replaceOne({ id: spaceId }, change.space, { upsert: true });
    const was = new Map(before.items.map(item => [spaceItemKey(item), item]));
    const writes = change.items
      .filter(item => was.get(spaceItemKey(item)) !== item)
      .map(item => ({ replaceOne: { filter: { space: spaceId, kind: item.kind, name: item.name }, replacement: item, upsert: true } }));
    if (writes.length) await db.collection<SpaceItemRecord>(COL.items).bulkWrite(writes, { ordered: false });
    const gone = change.removed.map(key => {
      const [kind, name] = key.split('/');
      return { space: spaceId, kind, name };
    });
    if (gone.length) await db.collection(COL.items).deleteMany({ $or: gone });
    // a repo that changed starts the space again: what the old one held is gone
    if (before.space && before.space.repo !== change.space.repo) {
      const keep = new Set(change.items.map(spaceItemKey));
      const stale = before.items.filter(item => !keep.has(spaceItemKey(item))).map(item => ({ space: spaceId, kind: item.kind, name: item.name }));
      if (stale.length) await db.collection(COL.items).deleteMany({ $or: stale });
    }
  },

  /** Names the repo of a project's space (the first share does it), keeping its computers when it is the same repo. */
  async setProjectRepo(projectId: string, repo: string): Promise<SpaceRecord> {
    await ensureSpaceIndexes();
    const db = await getDatabase();
    const id = projectSpaceId(projectId);
    const now = new Date().toISOString();
    const before = await db.collection<SpaceRecord>(COL.spaces).findOne({ id }, noId);
    if (before?.repo === repo) return before as SpaceRecord;
    const space: SpaceRecord = { id, repo, connectedAt: now, updatedAt: now, devices: [] };
    await db.collection<SpaceRecord>(COL.spaces).replaceOne({ id }, space, { upsert: true });
    await db.collection(COL.items).deleteMany({ space: id });
    return space;
  },

  /**
   * GitHub said a repo has a new name or owner (./github-webhook): every space on it follows, keeping
   * its computers and items, and remembers the old name for computers still on it. How many changed.
   */
  async renameRepo(from: string, to: string): Promise<number> {
    const db = await getDatabase();
    const result = await db
      .collection<SpaceRecord>(COL.spaces)
      .updateMany({ repo: from }, { $set: { repo: to, updatedAt: new Date().toISOString() }, $addToSet: { formerRepos: from }, } as never, { collation: SAME_NAME });
    // a name it had before and has again is no former name
    if (result.modifiedCount) await db.collection<SpaceRecord>(COL.spaces).updateMany({ repo: to }, { $pull: { formerRepos: to } } as never);
    return result.modifiedCount;
  },

  /** GitHub said a repo was deleted: every space on it is forgotten with its items, so the next share starts a new one. How many. */
  async forgetRepo(repo: string): Promise<number> {
    const db = await getDatabase();
    const spaces = await db.collection<SpaceRecord>(COL.spaces).find({ repo }, { projection: { _id: 0, id: 1 }, collation: SAME_NAME }).toArray();
    const ids = spaces.map(space => space.id);
    if (!ids.length) return 0;
    await db.collection(COL.items).deleteMany({ space: { $in: ids } });
    return (await db.collection(COL.spaces).deleteMany({ id: { $in: ids } })).deletedCount;
  },

  /**
   * A space's Code tab (./space spaceCodeView), for `clientId`. Only for a space the caller already
   * checked they may open (mySpaces lists exactly those). Null when there is none.
   */
  async code(spaceId: string, clientId: string): Promise<SpaceCodeView | null> {
    const db = await getDatabase();
    const space = await db.collection<SpaceRecord>(COL.spaces).findOne({ id: spaceId }, noId);
    if (!space) return null;
    const people = await peopleOf(db, space.devices.map(device => device.clientId));
    return spaceCodeView(space as SpaceRecord, clientId, Object.fromEntries([...people].map(([id, person]) => [id, person.name])));
  },

  /** An account's own space and the space of every project it is on, as the page and `mm space` read them. */
  async mySpaces(clientId: string): Promise<MySpaces> {
    const db = await getDatabase();
    const [projects, personal] = await Promise.all([
      projectsOf(db, clientId),
      db
        .collection<ProjectDocLite>('projects')
        .findOne({ clientId, personal: true } as never, { projection: { _id: 1, ...BRAND } })
        .catch(() => null),
    ]);
    const personalBrand = spaceMarks(brandMarks(personal?.brandKit), personal?.picture);
    const ids = [userSpaceId(clientId), ...projects.map(project => projectSpaceId(project.id))];
    const [spaces, items, people] = await Promise.all([
      db.collection<SpaceRecord>(COL.spaces).find({ id: { $in: ids } }, { projection: { _id: 0, code: 0, 'devices.history': 0 } }).toArray(),
      // a README's text and pictures are read when its dialog opens (itemReadme), not with every list
      db.collection<SpaceItemRecord>(COL.items).find({ space: { $in: ids } }, { projection: LIST_ITEM }).toArray(),
      peopleOf(db, projects.flatMap(project => project.people.map(person => person.clientId))),
    ]);
    const names = Object.fromEntries([...people].map(([id, person]) => [id, person.name]));
    const state = (id: string): SpaceState => ({
      space: (spaces.find(space => space.id === id) as SpaceRecord | undefined) ?? null,
      items: items.filter(item => item.space === id) as SpaceItemRecord[],
    });
    return {
      mine: spaceView(state(ids[0]), clientId),
      ...(personal && { personalProjectId: String(personal._id) }),
      ...(personalBrand && { personalBrand }),
      projects: projects.map(project => ({
        projectId: project.id,
        name: project.name,
        ...(project.brand && { brand: project.brand }),
        role: project.role,
        people: project.people.length,
        ...(people.get(project.people[0]?.clientId)?.name && project.people[0].role === 'owner' && { owner: people.get(project.people[0].clientId)!.name }),
        space: spaceView(state(projectSpaceId(project.id)), clientId, names),
        ...(project.role !== 'viewer' && {
          members: project.people.map(person => ({
            name: people.get(person.clientId)?.name ?? 'A member',
            ...(people.get(person.clientId)?.githubLogin && { githubLogin: people.get(person.clientId)!.githubLogin }),
            role: person.role,
            ...(person.clientId === clientId && { you: true }),
          })),
        }),
      })),
    };
  },

  /** Takes an account's computers off every space, and deletes its own space. The repos are untouched. */
  async forget(clientId: string): Promise<{ items: number }> {
    const db = await getDatabase();
    const own = userSpaceId(clientId);
    const [, items] = await Promise.all([db.collection(COL.spaces).deleteOne({ id: own }), db.collection(COL.items).deleteMany({ space: own })]);
    await db.collection(COL.spaces).updateMany({ 'devices.clientId': clientId }, { $pull: { devices: { clientId } } } as never);
    await db.collection(COL.items).updateMany({ 'devices.device': { $regex: `^${clientId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/` } }, { $pull: { devices: { device: { $regex: `^${clientId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/` } } } } as never);
    return { items: items.deletedCount };
  },
};
