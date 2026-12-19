import { ObjectId, type Db } from 'mongodb';
import { getViewerTier } from '@/lib/access';
import type { MemberTier } from '@/lib/memberships/tiers';
import { getDatabase } from '@/lib/mongodb';
import { BUNDLE_COLLECTION, type BundleDoc } from '@/lib/projectsync';
import { writepadBytes } from '@/lib/writepad/store';
import { bundleBytes, noRoomFor, storageCap, type StorageRaise } from './storage';

/** What is stored for cloud projects, counted, and the caps admins raised (see ./storage). */

const RAISES = 'storage_caps';
const LIVE = { deletedAt: { $exists: false } } as const;

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

export const storageRaisesDB = {
  async get(clientId: string): Promise<StorageRaise | null> {
    return (await getDatabase()).collection<StorageRaise>(RAISES).findOne({ clientId }, { projection: { _id: 0 } });
  },

  async list(): Promise<StorageRaise[]> {
    return (await getDatabase()).collection<StorageRaise>(RAISES).find({}, { projection: { _id: 0 } }).sort({ at: -1 }).toArray();
  },

  /** Sets one person's cap (it counts when it is more than their membership's). */
  async set(input: Omit<StorageRaise, 'at'>): Promise<StorageRaise> {
    const raise = withoutUndefined({ ...input, at: new Date().toISOString() });
    await (await getDatabase()).collection<StorageRaise>(RAISES).replaceOne({ clientId: input.clientId }, raise, { upsert: true });
    return raise;
  },

  /** Back to their membership's cap. */
  async remove(clientId: string): Promise<boolean> {
    return (await (await getDatabase()).collection(RAISES).deleteOne({ clientId })).deletedCount > 0;
  },
};

/**
 * The bytes stored for each project `ownerId` owns: its productions and
 * releases (a file several versions share is stored, and counted, once),
 * its project media, its brand kit's files and its Cloud Library's files. What is in a project's trash
 * isn't counted.
 */
export async function storageUsedBy(db: Db, ownerId: string): Promise<{ total: number; byProject: Record<string, number> }> {
  const projects = await db
    .collection('projects')
    .find({ clientId: ownerId }, { projection: { _id: 1, 'brandKit.assets.size': 1 } })
    .toArray();
  const byProject: Record<string, number> = {};
  for (const project of projects) {
    const assets = (project.brandKit?.assets ?? []) as { size?: number }[];
    byProject[project._id.toString()] = assets.reduce((sum, asset) => sum + (Number(asset.size) || 0), 0);
  }
  const ids = Object.keys(byProject);
  if (!ids.length) return { total: 0, byProject };

  const [bundles, media, library] = await Promise.all([
    Promise.all(
      Object.values(BUNDLE_COLLECTION).map(name =>
        db
          .collection<BundleDoc>(name)
          .find({ projectId: { $in: ids }, ...LIVE }, { projection: { projectId: 1, 'versions.files.key': 1, 'versions.files.size': 1 } })
          .toArray(),
      ),
    ),
    db
      .collection('mediaFiles')
      .aggregate<{ _id: string; bytes: number }>([{ $match: { projectId: { $in: ids }, ...LIVE } }, { $group: { _id: '$projectId', bytes: { $sum: '$fileSize' } } }])
      .toArray(),
    // the Cloud Library's files (lib/cloud-library): each content once per space
    db
      .collection('library_files')
      .aggregate<{ _id: string; bytes: number }>([{ $match: { space: { $in: ids }, state: 'stored' } }, { $group: { _id: '$space', bytes: { $sum: '$size' } } }])
      .toArray(),
  ]);
  for (const doc of bundles.flat()) {
    byProject[doc.projectId] = (byProject[doc.projectId] ?? 0) + bundleBytes(doc);
  }
  for (const row of [...media, ...library]) byProject[row._id] = (byProject[row._id] ?? 0) + (Number(row.bytes) || 0);
  // Writepad's repositories (lib/writepad): each file's content once per repository
  for (const [space, bytes] of Object.entries(await writepadBytes(db, ids))) byProject[space] = (byProject[space] ?? 0) + bytes;
  return { total: Object.values(byProject).reduce((a, b) => a + b, 0), byProject };
}

/** What one space stores, by what it is. A file several versions of a production share is counted once. */
export interface SpaceStorage {
  brand: number;
  productions: number;
  releases: number;
  media: number;
  /** The Cloud Library's files of this space. */
  library: number;
  /** Writepad's synced writing projects in this space (lib/writepad). */
  writepad: number;
  total: number;
}

/** What one space stores, split into its brand kit, productions, releases, media and Library. Trash is not counted. */
export async function spaceStorage(db: Db, projectId: string): Promise<SpaceStorage> {
  const sumOf = (rows: { bytes: number }[]) => Number(rows[0]?.bytes) || 0;
  const bundles = (kind: keyof typeof BUNDLE_COLLECTION) =>
    db
      .collection<BundleDoc>(BUNDLE_COLLECTION[kind])
      .find({ projectId, ...LIVE }, { projection: { 'versions.files.key': 1, 'versions.files.size': 1 } })
      .toArray()
      .then(docs => docs.reduce((sum, doc) => sum + bundleBytes(doc), 0));
  const [project, productions, releases, media, library, writepad] = await Promise.all([
    ObjectId.isValid(projectId) ? db.collection('projects').findOne({ _id: new ObjectId(projectId) }, { projection: { 'brandKit.assets.size': 1 } }) : null,
    bundles('production'),
    bundles('release'),
    db
      .collection('mediaFiles')
      .aggregate<{ bytes: number }>([{ $match: { projectId, ...LIVE } }, { $group: { _id: null, bytes: { $sum: '$fileSize' } } }])
      .toArray()
      .then(sumOf),
    db
      .collection('library_files')
      .aggregate<{ bytes: number }>([{ $match: { space: projectId, state: 'stored' } }, { $group: { _id: null, bytes: { $sum: '$size' } } }])
      .toArray()
      .then(sumOf),
    writepadBytes(db, [projectId]).then(bytes => bytes[projectId] ?? 0),
  ]);
  const brand = ((project?.brandKit?.assets ?? []) as { size?: number }[]).reduce((sum, asset) => sum + (Number(asset.size) || 0), 0);
  return { brand, productions, releases, media, library, writepad, total: brand + productions + releases + media + library + writepad };
}

export interface MemberStorage {
  tier: MemberTier;
  used: number;
  /** null: no cap. */
  cap: number | null;
  /** The admin's raise, when there is one. */
  raise: StorageRaise | null;
  byProject: Record<string, number>;
}

/** What one person stores, and their cap. */
export async function storageOf(db: Db, clientId: string): Promise<MemberStorage> {
  const [tier, raise, used] = await Promise.all([getViewerTier({ clientId }), storageRaisesDB.get(clientId), storageUsedBy(db, clientId)]);
  return { tier, used: used.total, cap: storageCap(tier, raise), raise, byProject: used.byProject };
}

/**
 * Whether `adding` more bytes fit in a project: they count against its
 * owner's cap. Returns what is wrong in words, or null when they fit.
 * Like the membership check beside it (projectSyncAccess), it is off in
 * development.
 */
export async function storageProblem(db: Db, projectId: string, adding: number): Promise<string | null> {
  if (process.env.NODE_ENV === 'development' || adding <= 0 || !ObjectId.isValid(projectId)) return null;
  const project = await db.collection('projects').findOne({ _id: new ObjectId(projectId) }, { projection: { clientId: 1 } });
  const owner = project?.clientId as string | undefined;
  if (!owner) return null;
  const storage = await storageOf(db, owner);
  return noRoomFor(adding, storage.used, storage.cap);
}
