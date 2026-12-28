import { ObjectId, type Db } from 'mongodb';
import { getUserByClientId, getUserByEmail } from '@/lib/auth/users';
import { canWrite, getProjectRole } from '@/lib/editor/project-access';
import { ensurePersonalProject } from '@/lib/projects/personal';
import { storageProblem } from '@/lib/projects/storage-store';
import {
  COLLECTIONS,
  DEFAULT_BRANCH,
  LINK_TTL_SECONDS,
  MAX_COMMITS_PER_REQUEST,
  MAX_OBJECT_BYTES,
  MAX_OBJECTS_PER_REQUEST,
  ISSUE_ACTIONS,
  PULL_ACTIONS,
  branchNameProblem,
  commitId,
  higherRole,
  isSha256,
  issueActionProblem,
  objectsOf,
  parseCommit,
  planPush,
  pullActionProblem,
  text,
  type Author,
  type CollaboratorRole,
  type Commit,
  type IssueAction,
  type PullAction,
  type PullState,
  type RepoRole,
} from '.';
import { mergeBase, mergeFiles, type Files } from './graph';
import { fail } from './http';
import { draftName } from './view';
import { readUrl, UPLOAD_HEADERS, uploadUrl, uploadedSize } from './storage';

// ---- Documents ------------------------------------------------------------------------------------------------

export interface Collaborator {
  clientId: string;
  role: CollaboratorRole;
  addedAt: Date;
  addedBy: string;
}

export interface RepoDoc {
  _id: ObjectId;
  /** The space (a `projects` document) it lives in. */
  spaceId: string;
  name: string;
  /** `name` in lower case, unique among a space's live repositories. */
  nameKey: string;
  description: string;
  defaultBranch: string;
  collaborators: Collaborator[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  pushedAt?: Date;
  /** The last commit sequence number handed out (fetch pages by it). */
  seq: number;
  /** The last pull request number handed out. */
  pulls: number;
  /** The last issue number handed out. */
  issues?: number;
  /** A push holds this while it numbers and stores its commits, so fetch never sees a gap. */
  pushing?: { until: Date };
  deletedAt?: Date;
}

interface ObjectDoc {
  _id: string;
  repoId: string;
  spaceId: string;
  sha256: string;
  size: number;
  at: Date;
  deletedAt?: Date;
}

export interface CommitDoc {
  _id: string;
  repoId: string;
  seq: number;
  id: string;
  parents: string[];
  author: Author;
  time: number;
  message: string;
  /** An array, not an object: paths hold dots, which MongoDB keys can't. */
  files: { path: string; sha256: string; size: number }[];
  pushedBy: string;
  pushedAt: Date;
}

interface RefDoc {
  _id: string;
  repoId: string;
  name: string;
  commit: string;
  updatedAt: Date;
  updatedBy: string;
}

interface Person {
  id: string;
  name: string;
}

interface PullDoc {
  _id: string;
  repoId: string;
  number: number;
  title: string;
  body: string;
  head: string;
  base: string;
  state: PullState;
  author: Person;
  createdAt: Date;
  updatedAt: Date;
  mergedAt?: Date;
  mergeCommit?: string;
  /** Where the base branch was when it was opened: what it changed is counted from there once it is merged. */
  openedAt?: string;
  /** The head branch's commit when it was merged or closed (while open, the branch's own). */
  headCommit?: string;
  comments: { id: string; author: Person; body: string; createdAt: Date }[];
  reviews: { author: Person; state: 'approved' | 'changes_requested'; body: string; createdAt: Date }[];
}

interface IssueDoc {
  _id: string;
  repoId: string;
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  author: Person;
  createdAt: Date;
  updatedAt: Date;
  comments: { id: string; author: Person; body: string; createdAt: Date }[];
}

const repos = (db: Db) => db.collection<RepoDoc>(COLLECTIONS.repos);
const objects = (db: Db) => db.collection<ObjectDoc>(COLLECTIONS.objects);
export const commits = (db: Db) => db.collection<CommitDoc>(COLLECTIONS.commits);
export const refs = (db: Db) => db.collection<RefDoc>(COLLECTIONS.refs);
export const pulls = (db: Db) => db.collection<PullDoc>(COLLECTIONS.pulls);
export const issues = (db: Db) => db.collection<IssueDoc>(COLLECTIONS.issues);

let indexed: Promise<unknown> | null = null;

/** The indexes the routes rely on, made once per server. */
export function ensureIndexes(db: Db) {
  indexed ??= Promise.all([
    repos(db).createIndex({ spaceId: 1, nameKey: 1 }),
    repos(db).createIndex({ 'collaborators.clientId': 1 }),
    objects(db).createIndex({ spaceId: 1 }),
    objects(db).createIndex({ repoId: 1 }),
    commits(db).createIndex({ repoId: 1, seq: 1 }),
    refs(db).createIndex({ repoId: 1 }),
    pulls(db).createIndex({ repoId: 1, number: -1 }),
    issues(db).createIndex({ repoId: 1, number: -1 }),
  ]).catch(e => {
    indexed = null;
    console.error('[writepad] indexes', e);
  });
  return indexed;
}

const LIVE = { deletedAt: { $exists: false } } as const;

async function personFor(clientId: string): Promise<Person> {
  const user = await getUserByClientId(clientId).catch(() => null);
  return { id: clientId, name: user?.name || user?.email?.split('@')[0] || clientId };
}

// ---- Spaces and repositories ----------------------------------------------------------------------------------

interface SpaceDoc {
  _id: ObjectId;
  clientId?: string;
  personal?: boolean;
  displayName?: string;
  sharedWith?: { clientId: string; role: string }[];
}

/** The spaces a person can make a repository in: theirs (the personal one made on first use) and the ones they edit. */
export async function spacesFor(db: Db, clientId: string) {
  await ensurePersonalProject(db, clientId);
  const docs = await db
    .collection<SpaceDoc>('projects')
    .find({ $or: [{ clientId }, { sharedWith: { $elemMatch: { clientId, role: { $in: ['admin', 'editor'] } } } }] })
    .project<SpaceDoc>({ clientId: 1, personal: 1, displayName: 1, sharedWith: 1 })
    .toArray();
  return docs
    .map(d => ({
      id: String(d._id),
      name: d.personal ? 'Personal' : d.displayName || 'Untitled space',
      personal: d.personal === true && d.clientId === clientId,
      role: (d.clientId === clientId ? 'owner' : d.sharedWith?.find(m => m.clientId === clientId)?.role) as RepoRole,
    }))
    .sort((a, b) => Number(b.personal) - Number(a.personal) || a.name.localeCompare(b.name));
}

/** A repository as the API shows it. */
export async function repoView(db: Db, repo: RepoDoc, role: RepoRole) {
  const [space, branches] = await Promise.all([
    db.collection<SpaceDoc>('projects').findOne({ _id: new ObjectId(repo.spaceId) }, { projection: { displayName: 1, personal: 1 } }),
    listRefs(db, String(repo._id)),
  ]);
  return {
    id: String(repo._id),
    name: repo.name,
    description: repo.description,
    spaceId: repo.spaceId,
    spaceName: space?.personal ? 'Personal' : space?.displayName || 'Untitled space',
    personal: space?.personal === true,
    defaultBranch: repo.defaultBranch,
    role,
    createdAt: repo.createdAt,
    updatedAt: repo.updatedAt,
    ...(repo.pushedAt && { pushedAt: repo.pushedAt }),
    branches,
  };
}

/** Every repository a person can open: in the spaces they belong to, and shared with them directly. */
export async function reposFor(db: Db, clientId: string) {
  const spaces = await db
    .collection<SpaceDoc>('projects')
    .find({ $or: [{ clientId }, { 'sharedWith.clientId': clientId }] })
    .project<SpaceDoc>({ _id: 1 })
    .toArray();
  const docs = await repos(db)
    .find({ ...LIVE, $or: [{ spaceId: { $in: spaces.map(s => String(s._id)) } }, { 'collaborators.clientId': clientId }] })
    .sort({ updatedAt: -1 })
    .limit(500)
    .toArray();
  const out = [];
  for (const repo of docs) {
    const spaceRole = await getProjectRole(db, repo.spaceId, clientId);
    const shared = repo.collaborators?.find(c => c.clientId === clientId)?.role ?? null;
    const role = higherRole(spaceRole, shared);
    if (role) out.push(await repoView(db, repo, role));
  }
  return out;
}

export async function createRepo(db: Db, clientId: string, spaceId: string, name: string, description: string) {
  if (!ObjectId.isValid(spaceId)) fail(404, 'no_space', 'There is no such space');
  const role = await getProjectRole(db, spaceId, clientId);
  if (!role) fail(404, 'no_space', 'There is no such space');
  if (!canWrite(role)) fail(403, 'forbidden', "You can only read this space: an editor can add projects to it");
  const nameKey = name.toLowerCase();
  if (await repos(db).findOne({ spaceId, nameKey, ...LIVE })) {
    fail(409, 'name_taken', `This space already has a project called "${name}". Pick another name, or open that one from MediaMake.`);
  }
  const now = new Date();
  const doc: RepoDoc = {
    _id: new ObjectId(),
    spaceId,
    name,
    nameKey,
    description,
    defaultBranch: DEFAULT_BRANCH,
    collaborators: [],
    createdBy: clientId,
    createdAt: now,
    updatedAt: now,
    seq: 0,
    pulls: 0,
  };
  await repos(db).insertOne(doc);
  return repoView(db, doc, role as RepoRole);
}

export async function updateRepo(db: Db, repo: RepoDoc, patch: { name?: string; description?: string }) {
  const set: Partial<RepoDoc> = { updatedAt: new Date() };
  if (patch.name !== undefined && patch.name !== repo.name) {
    const nameKey = patch.name.toLowerCase();
    if (await repos(db).findOne({ spaceId: repo.spaceId, nameKey, ...LIVE, _id: { $ne: repo._id } })) {
      fail(409, 'name_taken', `This space already has a project called "${patch.name}"`);
    }
    Object.assign(set, { name: patch.name, nameKey });
  }
  if (patch.description !== undefined) set.description = patch.description;
  await repos(db).updateOne({ _id: repo._id }, { $set: set });
  return { ...repo, ...set } as RepoDoc;
}

/** Moves a repository to the trash: it is no longer listed or reachable; its files are kept (and not counted). */
export async function deleteRepo(db: Db, repo: RepoDoc) {
  const now = new Date();
  await repos(db).updateOne({ _id: repo._id }, { $set: { deletedAt: now } });
  await objects(db).updateMany({ repoId: String(repo._id) }, { $set: { deletedAt: now } });
}

/** What a space's live Writepad repositories store, for its owner's storage count. */
export async function writepadBytes(db: Db, spaceIds: string[]): Promise<Record<string, number>> {
  if (!spaceIds.length) return {};
  const rows = await objects(db)
    .aggregate<{ _id: string; bytes: number }>([{ $match: { spaceId: { $in: spaceIds }, ...LIVE } }, { $group: { _id: '$spaceId', bytes: { $sum: '$size' } } }])
    .toArray();
  return Object.fromEntries(rows.map(r => [r._id, Number(r.bytes) || 0]));
}

// ---- Objects --------------------------------------------------------------------------------------------------

function parseObjectList(value: unknown): { sha256: string; size: number }[] {
  if (!Array.isArray(value)) fail(400, 'bad_request', 'objects must be a list of { sha256, size }');
  const list = value as unknown[];
  if (list.length > MAX_OBJECTS_PER_REQUEST) fail(400, 'too_many', `Send at most ${MAX_OBJECTS_PER_REQUEST} objects at a time`);
  return list.map(item => {
    const o = item as { sha256?: unknown; size?: unknown } | null;
    if (!o || !isSha256(o.sha256) || typeof o.size !== 'number' || !Number.isSafeInteger(o.size) || o.size < 0) {
      return fail(400, 'bad_request', 'Each object needs a sha256 (64 lowercase hex characters) and a size');
    }
    if (o.size > MAX_OBJECT_BYTES) fail(413, 'too_big', `A file is bigger than ${MAX_OBJECT_BYTES / 1_000_000} MB`);
    return { sha256: o.sha256 as string, size: o.size as number };
  });
}

/** The objects the repository lacks, each with a signed upload link. */
export async function missingObjects(db: Db, repo: RepoDoc, value: unknown) {
  const asked = parseObjectList(value);
  const repoId = String(repo._id);
  const have = new Set(
    (await objects(db).find({ _id: { $in: asked.map(o => `${repoId}:${o.sha256}`) } }, { projection: { sha256: 1 } }).toArray()).map(o => o.sha256),
  );
  const missing = [...new Map(asked.filter(o => !have.has(o.sha256)).map(o => [o.sha256, o])).values()];
  const room = await storageProblem(db, repo.spaceId, missing.reduce((sum, o) => sum + o.size, 0));
  if (room) fail(413, 'no_room', room);
  return {
    missing: await Promise.all(missing.map(async o => ({ sha256: o.sha256, url: await uploadUrl(repoId, o.sha256), headers: UPLOAD_HEADERS }))),
    expiresIn: LINK_TTL_SECONDS,
  };
}

/** Signed download links for the objects the repository has. */
export async function objectLinks(db: Db, repo: RepoDoc, value: unknown) {
  if (!Array.isArray(value) || !value.every(isSha256)) fail(400, 'bad_request', 'sha256s must be a list of sha256s');
  const shas = value as string[];
  if (shas.length > MAX_OBJECTS_PER_REQUEST) fail(400, 'too_many', `Ask for at most ${MAX_OBJECTS_PER_REQUEST} objects at a time`);
  const repoId = String(repo._id);
  const have = await objects(db).find({ _id: { $in: shas.map(s => `${repoId}:${s}`) } }, { projection: { sha256: 1 } }).toArray();
  return {
    objects: await Promise.all(have.map(async o => ({ sha256: o.sha256, url: await readUrl(repoId, o.sha256) }))),
    expiresIn: LINK_TTL_SECONDS,
  };
}

/** Records objects that were uploaded (checked in storage, at the size the commit says). Returns the ones that weren't. */
async function confirmObjects(db: Db, repo: RepoDoc, wanted: Map<string, number>): Promise<string[]> {
  const repoId = String(repo._id);
  const shas = [...wanted.keys()];
  const known = new Set(
    (await objects(db).find({ _id: { $in: shas.map(s => `${repoId}:${s}`) } }, { projection: { sha256: 1 } }).toArray()).map(o => o.sha256),
  );
  const unknown = shas.filter(s => !known.has(s));
  const missing: string[] = [];
  const now = new Date();
  // a few at a time: storage answers each HEAD separately
  for (let i = 0; i < unknown.length; i += 16) {
    const batch = unknown.slice(i, i + 16);
    const sizes = await Promise.all(batch.map(s => uploadedSize(repoId, s)));
    const found: ObjectDoc[] = [];
    batch.forEach((sha, j) => {
      if (sizes[j] === null || sizes[j] !== wanted.get(sha)) missing.push(sha);
      else found.push({ _id: `${repoId}:${sha}`, repoId, spaceId: repo.spaceId, sha256: sha, size: sizes[j] as number, at: now });
    });
    if (found.length) await objects(db).insertMany(found, { ordered: false }).catch(ignoreDuplicates);
  }
  return missing;
}

function ignoreDuplicates(e: { code?: number; writeErrors?: { code?: number }[] }) {
  const codes = e.writeErrors?.map(w => w.code) ?? [e.code];
  if (!codes.every(c => c === 11000)) throw e;
}

// ---- Commits --------------------------------------------------------------------------------------------------

const toCommit = (d: CommitDoc): Commit & { seq: number } => ({
  id: d.id,
  parents: d.parents,
  author: d.author,
  time: d.time,
  message: d.message,
  files: Object.fromEntries(d.files.map(f => [f.path, { sha256: f.sha256, size: f.size }])),
  seq: d.seq,
});

/** Commits pushed after `after`, oldest first (parents before children). */
export async function commitsAfter(db: Db, repo: RepoDoc, after: number, limit: number) {
  const n = Math.max(1, Math.min(MAX_COMMITS_PER_REQUEST, limit || MAX_COMMITS_PER_REQUEST));
  const docs = await commits(db)
    .find({ repoId: String(repo._id), seq: { $gt: after } })
    .sort({ seq: 1 })
    .limit(n + 1)
    .toArray();
  const page = docs.slice(0, n).map(toCommit);
  return { commits: page, next: page.length ? page[page.length - 1].seq : after, done: docs.length <= n };
}

async function existing(db: Db, repoId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const found = await commits(db).find({ _id: { $in: ids.map(id => `${repoId}:${id}`) } }, { projection: { id: 1 } }).toArray();
  return new Set(found.map(c => c.id));
}

/** Stores pushed commits, after checking each one's id, parents and objects. */
export async function pushCommits(db: Db, repo: RepoDoc, clientId: string, value: unknown) {
  if (!Array.isArray(value)) fail(400, 'bad_request', 'commits must be a list');
  const list = value as unknown[];
  if (list.length > MAX_COMMITS_PER_REQUEST) fail(400, 'too_many', `Send at most ${MAX_COMMITS_PER_REQUEST} commits at a time`);
  const parsed: Commit[] = list.map(v => {
    const r = parseCommit(v);
    return 'error' in r ? fail(400, 'bad_commit', r.error) : r.commit;
  });
  const repoId = String(repo._id);
  const mentioned = [...new Set(parsed.flatMap(c => [c.id, ...c.parents]))];
  const have = await existing(db, repoId, mentioned);
  const plan = planPush(parsed, id => have.has(id));
  if ('missingParent' in plan) {
    const { commit, parent } = plan.missingParent;
    fail(400, 'missing_parent', `Commit ${commit.slice(0, 8)} needs commit ${parent.slice(0, 8)}, which MediaMake doesn't have: push it first`);
  }
  const add = (plan as { add: Commit[] }).add;
  if (!add.length) return { accepted: 0 };
  const missing = await confirmObjects(db, repo, objectsOf(add));
  if (missing.length) {
    fail(400, 'missing_object', `${missing.length} file(s) were not uploaded before their commits`, { missing: missing.slice(0, 50) });
  }
  return storeCommits(db, repo, clientId, add);
}

/** Numbers and stores commits already checked, in order (parents before children). */
async function storeCommits(db: Db, repo: RepoDoc, clientId: string, add: Commit[]) {
  const repoId = String(repo._id);
  // number and store them under the push lock, so a fetch never sees a later commit before an earlier one
  const until = new Date(Date.now() + 60_000);
  const locked = await repos(db).findOneAndUpdate(
    { _id: repo._id, $or: [{ pushing: { $exists: false } }, { 'pushing.until': { $lt: new Date() } }] },
    { $set: { pushing: { until } }, $inc: { seq: add.length } },
    { returnDocument: 'after' },
  );
  if (!locked) fail(409, 'busy', 'Someone is syncing this project right now. Try again in a moment.');
  try {
    const first = (locked as RepoDoc).seq - add.length + 1;
    const now = new Date();
    const docs: CommitDoc[] = add.map((c, i) => ({
      _id: `${repoId}:${c.id}`,
      repoId,
      seq: first + i,
      id: c.id,
      parents: c.parents,
      author: c.author,
      time: c.time,
      message: c.message,
      files: Object.entries(c.files).map(([path, f]) => ({ path, sha256: f.sha256, size: f.size })),
      pushedBy: clientId,
      pushedAt: now,
    }));
    await commits(db).insertMany(docs, { ordered: true }).catch(ignoreDuplicates);
  } finally {
    await repos(db).updateOne({ _id: repo._id }, { $unset: { pushing: '' }, $set: { pushedAt: new Date(), updatedAt: new Date() } });
  }
  return { accepted: add.length };
}

/**
 * Whether every commit of `targets` is `from` or an ancestor of it: a walk down the parents, a level at a time.
 * Stops after `budget` commits (a branch that long is answered "no").
 */
export async function contains(db: Db, repoId: string, from: string, targets: string[], budget = 20_000): Promise<boolean> {
  const wanted = new Set(targets.filter(t => t !== from));
  if (!wanted.size) return true;
  const seen = new Set<string>([from]);
  let frontier = [from];
  while (frontier.length && seen.size < budget) {
    const docs = await commits(db)
      .find({ _id: { $in: frontier.map(id => `${repoId}:${id}`) } }, { projection: { parents: 1 } })
      .toArray();
    const next: string[] = [];
    for (const d of docs) {
      for (const p of d.parents) {
        if (seen.has(p)) continue;
        seen.add(p);
        wanted.delete(p);
        next.push(p);
      }
    }
    if (!wanted.size) return true;
    frontier = next;
  }
  return false;
}

// ---- Branches -------------------------------------------------------------------------------------------------

export async function listRefs(db: Db, repoId: string) {
  const docs = await refs(db).find({ repoId }).sort({ name: 1 }).toArray();
  return docs.map(r => ({ name: r.name, commit: r.commit }));
}

const refId = (repoId: string, name: string) => `${repoId}:${name}`;

async function needCommit(db: Db, repoId: string, id: unknown) {
  if (!isSha256(id) || !(await existing(db, repoId, [id])).has(id)) {
    fail(400, 'missing_commit', 'MediaMake has no such commit: push the commits first');
  }
}

export async function createRef(db: Db, repo: RepoDoc, clientId: string, name: unknown, commit: unknown) {
  const problem = branchNameProblem(name);
  if (problem) fail(400, 'bad_branch_name', `That draft name won't do: ${problem}`);
  const repoId = String(repo._id);
  await needCommit(db, repoId, commit);
  try {
    await refs(db).insertOne({
      _id: refId(repoId, name as string),
      repoId,
      name: name as string,
      commit: commit as string,
      updatedAt: new Date(),
      updatedBy: clientId,
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) fail(409, 'ref_exists', `There is already a draft called "${name}" on MediaMake`);
    throw e;
  }
  await repos(db).updateOne({ _id: repo._id }, { $set: { updatedAt: new Date() } });
  return { name: name as string, commit: commit as string };
}

/** Moves a branch only if it still points at `old` (compare-and-swap); a fast forward unless `force`. */
export async function moveRef(db: Db, repo: RepoDoc, clientId: string, input: { name: unknown; old: unknown; new: unknown; force?: unknown }) {
  const repoId = String(repo._id);
  const name = input.name as string;
  if (branchNameProblem(name)) fail(400, 'bad_branch_name', 'There is no such draft');
  if (!isSha256(input.old)) fail(400, 'bad_request', 'old must be the commit the branch points at');
  await needCommit(db, repoId, input.new);
  const force = input.force === true;
  if (force && name === repo.defaultBranch) fail(403, 'forbidden', `The ${repo.defaultBranch} branch can't be force-pushed: pull and merge instead`);
  const current = await refs(db).findOne({ _id: refId(repoId, name) });
  if (!current) fail(404, 'no_branch', `There is no draft called "${name}"`);
  if ((current as RefDoc).commit !== input.old) {
    fail(409, 'stale', `MediaMake has newer work on ${draftName(name)}: press Sync to bring it in first`, { commit: (current as RefDoc).commit });
  }
  if (!force && !(await contains(db, repoId, input.new as string, [input.old as string]))) {
    fail(409, 'not_fast_forward', `MediaMake has newer work on ${draftName(name)}: press Sync to bring it in first`);
  }
  const moved = await refs(db).updateOne(
    { _id: refId(repoId, name), commit: input.old as string },
    { $set: { commit: input.new as string, updatedAt: new Date(), updatedBy: clientId } },
  );
  if (!moved.modifiedCount && input.old !== input.new) {
    const now = await refs(db).findOne({ _id: refId(repoId, name) });
    fail(409, 'stale', `${draftName(name)} changed on MediaMake just now. Look again, then try once more.`, { commit: now?.commit });
  }
  await repos(db).updateOne({ _id: repo._id }, { $set: { updatedAt: new Date() } });
  await markMerged(db, repoId, name, input.new as string);
  return { name, commit: input.new as string };
}

/**
 * A branch now contains the whole of an open pull request into it: it is merged, however that came about (the writer
 * settled a clash in the app and pressed Sync, say), as on GitHub.
 */
async function markMerged(db: Db, repoId: string, base: string, commit: string) {
  for (const p of await pulls(db).find({ repoId, base, state: 'open' }).toArray()) {
    const head = await refCommit(db, repoId, p.head);
    if (!head || !(await contains(db, repoId, commit, [head]))) continue;
    const now = new Date();
    await pulls(db).updateOne(
      { _id: p._id, state: 'open' },
      { $set: { state: 'merged', mergedAt: now, updatedAt: now, mergeCommit: commit, headCommit: head } },
    );
  }
}

export async function deleteRef(db: Db, repo: RepoDoc, name: string | null) {
  if (!name || branchNameProblem(name)) fail(400, 'bad_request', 'Name the draft to delete');
  if (name === repo.defaultBranch) fail(403, 'forbidden', `${draftName(repo.defaultBranch)} can't be deleted`);
  const gone = await refs(db).deleteOne({ _id: refId(String(repo._id), name as string) });
  if (!gone.deletedCount) fail(404, 'no_branch', `There is no draft called "${name}"`);
  return { deleted: true };
}

// ---- Pull requests --------------------------------------------------------------------------------------------

async function refCommit(db: Db, repoId: string, name: string) {
  return (await refs(db).findOne({ _id: refId(repoId, name) }))?.commit ?? null;
}

async function pullView(db: Db, p: PullDoc) {
  const [head, base] = await Promise.all([refCommit(db, p.repoId, p.head), refCommit(db, p.repoId, p.base)]);
  const { _id, repoId, ...rest } = p;
  void _id;
  void repoId;
  return { ...rest, headCommit: p.state === 'open' ? head : (p.headCommit ?? head), baseCommit: base };
}

export async function listPulls(db: Db, repo: RepoDoc, state: string | null) {
  const filter: Record<string, unknown> = { repoId: String(repo._id) };
  if (state && state !== 'all') filter.state = state;
  else if (!state) filter.state = 'open';
  const docs = await pulls(db).find(filter).sort({ number: -1 }).limit(200).toArray();
  return { pulls: await Promise.all(docs.map(p => pullView(db, p))) };
}

export async function openPull(db: Db, repo: RepoDoc, clientId: string, input: Record<string, unknown>) {
  const repoId = String(repo._id);
  const title = text(input.title, 200);
  if (!title) fail(400, 'bad_request', 'Give the suggestion a title');
  const head = input.head as string;
  const base = (typeof input.base === 'string' && input.base) || repo.defaultBranch;
  if (typeof head !== 'string' || head === base) fail(400, 'bad_request', 'Switch to another draft first: a suggestion adds the changes of one draft to the main one');
  const [headCommit, baseCommit] = await Promise.all([refCommit(db, repoId, head), refCommit(db, repoId, base)]);
  if (!headCommit) fail(404, 'no_branch', `"${head}" isn't on MediaMake yet: press Sync on it first`);
  if (!baseCommit) fail(404, 'no_branch', `${draftName(base)} isn't on MediaMake yet: press Sync on it first`);
  if (await pulls(db).findOne({ repoId, head, base, state: 'open' })) {
    fail(409, 'pull_exists', `"${head}" already has an open suggestion`);
  }
  if (await contains(db, repoId, baseCommit as string, [headCommit as string])) {
    fail(400, 'nothing_new', `"${head}" has nothing new yet: write something in it and press Sync first`);
  }
  const counted = await repos(db).findOneAndUpdate({ _id: repo._id }, { $inc: { pulls: 1 } }, { returnDocument: 'after' });
  const number = (counted as RepoDoc).pulls;
  const now = new Date();
  const doc: PullDoc = {
    _id: `${repoId}:${number}`,
    repoId,
    number,
    title: title as string,
    body: text(input.body, 20_000) ?? '',
    head,
    base,
    state: 'open',
    author: await personFor(clientId),
    createdAt: now,
    updatedAt: now,
    openedAt: baseCommit as string,
    comments: [],
    reviews: [],
  };
  await pulls(db).insertOne(doc);
  return pullView(db, doc);
}

export async function getPull(db: Db, repo: RepoDoc, number: number): Promise<PullDoc> {
  const p = Number.isSafeInteger(number) ? await pulls(db).findOne({ _id: `${String(repo._id)}:${number}` }) : null;
  if (!p) return fail(404, 'no_pull', `There is no suggestion #${number}`);
  return p;
}

export async function readPull(db: Db, repo: RepoDoc, number: number) {
  return pullView(db, await getPull(db, repo, number));
}

export async function actOnPull(db: Db, repo: RepoDoc, role: RepoRole, clientId: string, number: number, input: Record<string, unknown>) {
  const p = await getPull(db, repo, number);
  const action = input.action as PullAction;
  if (!PULL_ACTIONS.includes(action)) fail(400, 'bad_request', `action must be one of ${PULL_ACTIONS.join(', ')}`);
  // the push that carried the merge marked it already (markMerged)
  if (action === 'merged' && p.state === 'merged') return pullView(db, p);
  const problem = pullActionProblem(action, p.state, role, p.author.id === clientId);
  if (problem) fail(403, 'forbidden', problem);
  if (action === 'accept') return acceptPull(db, repo, clientId, p);
  const now = new Date();
  const repoId = String(repo._id);
  const set: Partial<PullDoc> = { updatedAt: now };
  const push: Record<string, unknown> = {};
  const pull: Record<string, unknown> = {};
  switch (action) {
    case 'comment': {
      const body = text(input.body, 20_000);
      if (!body) fail(400, 'bad_request', 'Write the comment first');
      push.comments = { id: new ObjectId().toHexString(), author: await personFor(clientId), body, createdAt: now };
      break;
    }
    case 'approve':
    case 'request_changes': {
      pull.reviews = { 'author.id': clientId };
      push.reviews = {
        author: await personFor(clientId),
        state: action === 'approve' ? 'approved' : 'changes_requested',
        body: text(input.body, 20_000) ?? '',
        createdAt: now,
      };
      break;
    }
    case 'close':
      set.state = 'closed';
      set.headCommit = (await refCommit(db, repoId, p.head)) ?? p.headCommit;
      break;
    case 'reopen':
      set.state = 'open';
      break;
    case 'edit': {
      const title = text(input.title, 200);
      if (title) set.title = title;
      const body = text(input.body, 20_000);
      if (body !== null) set.body = body;
      break;
    }
    case 'merged': {
      if (!isSha256(input.commit)) fail(400, 'bad_request', 'Say which commit merged it');
      const [base, head] = await Promise.all([refCommit(db, repoId, p.base), refCommit(db, repoId, p.head)]);
      if (!base || !head) fail(409, 'no_branch', 'One of its drafts is gone');
      if (!(await contains(db, repoId, base as string, [input.commit as string, head as string]))) {
        fail(409, 'not_merged', `${draftName(p.base)} on MediaMake doesn't have its changes yet: press Sync first`);
      }
      Object.assign(set, { state: 'merged', mergedAt: now, mergeCommit: input.commit as string, headCommit: head as string });
      break;
    }
  }
  // two steps when a review replaces the reviewer's earlier one ($pull and $push can't touch one array at once)
  if (Object.keys(pull).length) await pulls(db).updateOne({ _id: p._id }, { $pull: pull } as never);
  await pulls(db).updateOne({ _id: p._id }, { $set: set, ...(Object.keys(push).length && { $push: push }) } as never);
  return readPull(db, repo, number);
}

/**
 * Merges an open pull request here, for the web page, when no file changed on both sides: a merge commit with the base
 * branch first, exactly as the app makes one. Files both sides changed are the writer's to combine, in the app.
 */
async function acceptPull(db: Db, repo: RepoDoc, clientId: string, p: PullDoc) {
  const repoId = String(repo._id);
  const [base, head] = await Promise.all([refCommit(db, repoId, p.base), refCommit(db, repoId, p.head)]);
  if (!base || !head) return fail(409, 'no_branch', 'One of its drafts is gone');
  const docs = await commits(db).find({ repoId }, { projection: { id: 1, parents: 1, time: 1 } }).toArray();
  const graph = new Map(docs.map(d => [d.id, d]));
  const start = mergeBase(graph, base, head);
  const files = async (id: string | null): Promise<Files> => {
    const doc = id ? await commits(db).findOne({ _id: `${repoId}:${id}` }) : null;
    return Object.fromEntries((doc?.files ?? []).map(f => [f.path, { sha256: f.sha256, size: f.size }]));
  };
  const [before, ours, theirs] = await Promise.all([files(start), files(base), files(head)]);
  const merged = mergeFiles(before, ours, theirs);
  if ('clashes' in merged) {
    return fail(409, 'clash', 'Both drafts changed the same documents. Accept it in Writepad, where you choose what to keep.', { clashes: merged.clashes });
  }
  const person = await personFor(clientId);
  const commit: Omit<Commit, 'id'> = {
    parents: [base, head],
    author: { name: person.name, id: person.id },
    // later than both, as every commit is later than its parents
    time: Math.max(Date.now(), (graph.get(base)?.time ?? 0) + 1, (graph.get(head)?.time ?? 0) + 1),
    message: `Accept suggestion #${p.number}: ${p.title}`,
    files: merged.files,
  };
  const id = commitId(commit);
  await storeCommits(db, repo, clientId, [{ id, ...commit }]);
  // compare-and-swap, as a push: someone may have synced meanwhile (this also marks it merged)
  await moveRef(db, repo, clientId, { name: p.base, old: base, new: id });
  return readPull(db, repo, p.number);
}

// ---- Issues ---------------------------------------------------------------------------------------------------

const issueView = ({ _id, repoId, ...rest }: IssueDoc, clientId: string) => {
  void _id;
  void repoId;
  return { ...rest, mine: rest.author.id === clientId };
};

export async function listIssues(db: Db, repo: RepoDoc, clientId: string, state: string | null) {
  const filter: Record<string, unknown> = { repoId: String(repo._id) };
  if (state !== 'all') filter.state = state === 'closed' ? 'closed' : 'open';
  const docs = await issues(db).find(filter).sort({ number: -1 }).limit(200).toArray();
  return { issues: docs.map(d => issueView(d, clientId)) };
}

export async function openIssue(db: Db, repo: RepoDoc, clientId: string, input: Record<string, unknown>) {
  const title = text(input.title, 200);
  if (!title) fail(400, 'bad_request', 'Give it a title');
  const counted = await repos(db).findOneAndUpdate({ _id: repo._id }, { $inc: { issues: 1 } }, { returnDocument: 'after' });
  const number = (counted as RepoDoc).issues as number;
  const now = new Date();
  const doc: IssueDoc = {
    _id: `${String(repo._id)}:${number}`,
    repoId: String(repo._id),
    number,
    title: title as string,
    body: text(input.body, 20_000) ?? '',
    state: 'open',
    author: await personFor(clientId),
    createdAt: now,
    updatedAt: now,
    comments: [],
  };
  await issues(db).insertOne(doc);
  return issueView(doc, clientId);
}

async function getIssue(db: Db, repo: RepoDoc, number: number): Promise<IssueDoc> {
  const doc = Number.isSafeInteger(number) ? await issues(db).findOne({ _id: `${String(repo._id)}:${number}` }) : null;
  return doc ?? fail(404, 'no_issue', `There is no note #${number}`);
}

export async function readIssue(db: Db, repo: RepoDoc, clientId: string, number: number) {
  return issueView(await getIssue(db, repo, number), clientId);
}

export async function actOnIssue(db: Db, repo: RepoDoc, role: RepoRole, clientId: string, number: number, input: Record<string, unknown>) {
  const doc = await getIssue(db, repo, number);
  const action = input.action as IssueAction;
  if (!ISSUE_ACTIONS.includes(action)) fail(400, 'bad_request', `action must be one of ${ISSUE_ACTIONS.join(', ')}`);
  const problem = issueActionProblem(action, doc.state, role, doc.author.id === clientId);
  if (problem) fail(403, 'forbidden', problem);
  const now = new Date();
  const set: Partial<IssueDoc> = { updatedAt: now };
  const push: Record<string, unknown> = {};
  if (action === 'comment') {
    const body = text(input.body, 20_000);
    if (!body) fail(400, 'bad_request', 'Write the comment first');
    push.comments = { id: new ObjectId().toHexString(), author: await personFor(clientId), body, createdAt: now };
  } else if (action === 'edit') {
    const title = text(input.title, 200);
    if (title) set.title = title;
    const body = text(input.body, 20_000);
    if (body !== null) set.body = body;
  } else set.state = action === 'close' ? 'closed' : 'open';
  await issues(db).updateOne({ _id: doc._id }, { $set: set, ...(Object.keys(push).length && { $push: push }) } as never);
  return readIssue(db, repo, clientId, number);
}

// ---- Collaborators --------------------------------------------------------------------------------------------

export async function listCollaborators(db: Db, repo: RepoDoc) {
  const space = await db.collection<SpaceDoc>('projects').findOne({ _id: new ObjectId(repo.spaceId) });
  const people = await Promise.all(
    (repo.collaborators ?? []).map(async c => {
      const user = await getUserByClientId(c.clientId).catch(() => null);
      return { id: c.clientId, name: user?.name || c.clientId, ...(user?.email && { email: user.email }), role: c.role };
    }),
  );
  return {
    collaborators: people,
    space: {
      id: repo.spaceId,
      name: space?.personal ? 'Personal' : space?.displayName || 'Untitled space',
      members: 1 + (space?.sharedWith?.length ?? 0),
    },
  };
}

export async function addCollaborator(db: Db, repo: RepoDoc, clientId: string, email: unknown, role: unknown) {
  if (typeof email !== 'string' || !email.includes('@')) fail(400, 'bad_request', 'Give their email address');
  if (role !== 'admin' && role !== 'editor' && role !== 'viewer') fail(400, 'bad_request', 'The role is admin, editor or viewer');
  const user = await getUserByEmail(email as string);
  if (!user) fail(404, 'no_account', `No MediaMake account uses ${email}. Ask them to sign up first, then share again.`);
  const person = (user as { clientId: string }).clientId;
  if (person === clientId) fail(400, 'bad_request', 'You already have this project');
  const entry: Collaborator = { clientId: person, role: role as CollaboratorRole, addedAt: new Date(), addedBy: clientId };
  await repos(db).updateOne({ _id: repo._id }, { $pull: { collaborators: { clientId: person } } });
  await repos(db).updateOne({ _id: repo._id }, { $push: { collaborators: entry }, $set: { updatedAt: new Date() } });
  const fresh = await repos(db).findOne({ _id: repo._id });
  return listCollaborators(db, fresh as RepoDoc);
}

export async function removeCollaborator(db: Db, repo: RepoDoc, person: string | null) {
  if (!person) fail(400, 'bad_request', 'Say whose access to remove');
  await repos(db).updateOne({ _id: repo._id }, { $pull: { collaborators: { clientId: person as string } }, $set: { updatedAt: new Date() } });
  const fresh = await repos(db).findOne({ _id: repo._id });
  return listCollaborators(db, fresh as RepoDoc);
}
