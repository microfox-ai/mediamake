import { MongoClient, type Collection, type Db, type Document, type Filter } from 'mongodb';
import type { NodeMeta, NodeRec, Project, RevisionRec, TokenRec, UserSettingsRec } from '../types';
import { StorageConflict, type SaveContentResult, type Storage } from './types';

type Row<T> = Omit<T, 'id'> & { _id: string };
const toRow = <T extends { id: string }>(v: T): Row<T> => { const { id, ...rest } = v; return { _id: id, ...rest } as Row<T>; };
const fromRow = <T>(r: Document | null): T | null => { if (!r) return null; const { _id, ...rest } = r; return { id: _id, ...rest } as T; };
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const subtree = (p: string) => ({ $regex: `^${escapeRegex(p)}(/|$)` });

export class MongoStorage implements Storage {
  private client: MongoClient;
  private db!: Db;
  /** The connect-and-index step. Cleared when it fails, so the NEXT call tries again (a database that was down at boot must not stay broken until a restart). */
  private starting: Promise<void> | null = null;

  constructor(uri: string, private dbName: string) {
    this.client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  }

  private get ready(): Promise<void> {
    if (!this.starting) this.starting = this.init().catch((e) => { this.starting = null; throw e; });
    return this.starting;
  }

  private async init() {
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    await Promise.all([
      this.db.collection('wp_projects').createIndex({ ownerId: 1, updatedAt: -1 }),
      this.db.collection('wp_nodes').createIndex({ ownerId: 1, projectId: 1, pathKey: 1 }, { unique: true }),
      this.db.collection('wp_nodes').createIndex({ ownerId: 1, projectId: 1, path: 1 }),
      this.db.collection('wp_revisions').createIndex({ ownerId: 1, projectId: 1, nodeId: 1, createdAt: -1 }),
      this.db.collection('wp_settings').createIndex({ ownerId: 1 }, { unique: true }),
      this.db.collection('wp_tokens').createIndex({ tokenHash: 1 }, { unique: true }),
      this.db.collection('wp_tokens').createIndex({ ownerId: 1 }),
    ]);
  }
  private async col(name: string): Promise<Collection<Document>> { await this.ready; return this.db.collection(name); }
  async close() { await this.client.close(); }

  async ping() { await this.ready; await this.db.command({ ping: 1 }); }

  async listProjects(o: string) { return (await (await this.col('wp_projects')).find({ ownerId: o }).sort({ updatedAt: -1 }).toArray()).map((r) => fromRow<Project>(r)!); }
  async getProject(o: string, id: string) { return fromRow<Project>(await (await this.col('wp_projects')).findOne({ _id: id as never, ownerId: o })); }
  async insertProject(p: Project) { await (await this.col('wp_projects')).insertOne(toRow(p) as Document); }
  async updateProject(o: string, id: string, patch: Partial<Project>) {
    const r = await (await this.col('wp_projects')).findOneAndUpdate({ _id: id as never, ownerId: o }, { $set: patch as Document }, { returnDocument: 'after' });
    return fromRow<Project>(r);
  }
  async deleteProject(o: string, id: string) {
    const r = await (await this.col('wp_projects')).deleteOne({ _id: id as never, ownerId: o });
    if (r.deletedCount === 0) return false;
    await (await this.col('wp_nodes')).deleteMany({ ownerId: o, projectId: id });
    await (await this.col('wp_revisions')).deleteMany({ ownerId: o, projectId: id });
    return true;
  }

  async countNodes(o: string, pid: string) { return (await this.col('wp_nodes')).countDocuments({ ownerId: o, projectId: pid }); }
  async getNodesByPathKeys(o: string, pid: string, keys: string[]) {
    if (!keys.length) return [];
    const rows = await (await this.col('wp_nodes')).find({ ownerId: o, projectId: pid, pathKey: { $in: keys } }, { projection: { content: 0 } }).toArray();
    return rows.map((r) => fromRow<NodeMeta>(r)!);
  }
  async listNodes(o: string, pid: string) {
    const rows = await (await this.col('wp_nodes')).find({ ownerId: o, projectId: pid }, { projection: { content: 0 } }).sort({ path: 1 }).toArray();
    return rows.map((r) => fromRow<NodeMeta>(r)!);
  }
  async listNodesWithContent(o: string, pid: string) { return (await (await this.col('wp_nodes')).find({ ownerId: o, projectId: pid }).toArray()).map((r) => fromRow<NodeRec>(r)!); }
  async getNode(o: string, pid: string, id: string) { return fromRow<NodeRec>(await (await this.col('wp_nodes')).findOne({ _id: id as never, ownerId: o, projectId: pid })); }
  async getNodeByPath(o: string, pid: string, p: string) { return fromRow<NodeRec>(await (await this.col('wp_nodes')).findOne({ ownerId: o, projectId: pid, path: p })); }
  async insertNode(n: NodeRec) {
    try { await (await this.col('wp_nodes')).insertOne(toRow(n) as Document); }
    catch (e) { if ((e as { code?: number }).code === 11000) throw new StorageConflict(); throw e; }
  }
  async updateNodeMeta(o: string, pid: string, id: string, patch: Partial<NodeRec>) {
    return fromRow<NodeRec>(await (await this.col('wp_nodes')).findOneAndUpdate({ _id: id as never, ownerId: o, projectId: pid }, { $set: patch as Document }, { returnDocument: 'after' }));
  }
  async saveContent(o: string, pid: string, id: string, expected: number, next: { content: string; hash: string; updatedAt: string }): Promise<SaveContentResult> {
    const col = await this.col('wp_nodes');
    // Atomic compare-and-set: only succeeds if the version is still the one the caller saw.
    const updated = await col.findOneAndUpdate(
      { _id: id as never, ownerId: o, projectId: pid, kind: 'doc', version: expected },
      { $set: { content: next.content, hash: next.hash, updatedAt: next.updatedAt }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );
    if (updated) return { ok: true, node: fromRow<NodeRec>(updated)! };
    const current = fromRow<NodeRec>(await col.findOne({ _id: id as never, ownerId: o, projectId: pid, kind: 'doc' }));
    return current ? { ok: false, reason: 'stale', current } : { ok: false, reason: 'not_found' };
  }
  async moveSubtree(o: string, pid: string, from: string, to: string, updatedAt: string) {
    const fromLen = [...from].length;
    const r = await (await this.col('wp_nodes')).updateMany(
      { ownerId: o, projectId: pid, path: subtree(from) } as Filter<Document>,
      [
        { $set: { path: { $concat: [to, { $substrCP: ['$path', fromLen, { $strLenCP: '$path' }] }] }, updatedAt } },
        { $set: { pathKey: { $toLower: '$path' } } },
      ],
    );
    // pathKey: NFC-normalise on the app side for exactness
    const moved = await (await this.col('wp_nodes')).find({ ownerId: o, projectId: pid, path: subtree(to) }).project({ path: 1 }).toArray();
    await Promise.all(moved.map(async (m) => (await this.col('wp_nodes')).updateOne({ _id: m._id }, { $set: { pathKey: String(m.path).normalize('NFC').toLowerCase() } })));
    return r.modifiedCount;
  }
  async deleteSubtree(o: string, pid: string, p: string) {
    const col = await this.col('wp_nodes');
    const ids = (await col.find({ ownerId: o, projectId: pid, path: subtree(p) } as Filter<Document>).project({ _id: 1 }).toArray()).map((r) => String(r._id));
    if (ids.length) await col.deleteMany({ ownerId: o, projectId: pid, _id: { $in: ids } as never });
    return ids;
  }

  async insertRevision(r: RevisionRec) { await (await this.col('wp_revisions')).insertOne(toRow(r) as Document); }
  async listRevisions(o: string, pid: string, nodeId: string) {
    const rows = await (await this.col('wp_revisions')).find({ ownerId: o, projectId: pid, nodeId }, { projection: { content: 0 } }).sort({ createdAt: -1, version: -1 }).toArray();
    return rows.map((r) => fromRow<Omit<RevisionRec, 'content'>>(r)!);
  }
  async getRevision(o: string, pid: string, id: string) { return fromRow<RevisionRec>(await (await this.col('wp_revisions')).findOne({ _id: id as never, ownerId: o, projectId: pid })); }
  async latestRevision(o: string, pid: string, nodeId: string) {
    return fromRow<RevisionRec>(await (await this.col('wp_revisions')).findOne({ ownerId: o, projectId: pid, nodeId }, { sort: { createdAt: -1, version: -1 } }));
  }
  async replaceRevision(o: string, pid: string, id: string, patch: Partial<RevisionRec>) {
    await (await this.col('wp_revisions')).updateOne({ _id: id as never, ownerId: o, projectId: pid }, { $set: patch as Document });
  }
  async setRevisionLabel(o: string, pid: string, id: string, label: string | null) {
    const r = await (await this.col('wp_revisions')).updateOne({ _id: id as never, ownerId: o, projectId: pid }, { $set: label ? { label, auto: false } : { label: null } });
    return r.matchedCount > 0;
  }

  async getUserSettings(o: string) { const r = await (await this.col('wp_settings')).findOne({ ownerId: o }); if (!r) return null; const { _id, ...rest } = r; return rest as unknown as UserSettingsRec; }
  async putUserSettings(s: UserSettingsRec) { await (await this.col('wp_settings')).replaceOne({ ownerId: s.ownerId }, { ...s }, { upsert: true }); }
  async insertToken(t: TokenRec) { await (await this.col('wp_tokens')).insertOne(toRow(t) as Document); }
  async listTokens(o: string) { return (await (await this.col('wp_tokens')).find({ ownerId: o }).toArray()).map((r) => fromRow<TokenRec>(r)!); }
  async deleteToken(o: string, id: string) { return (await (await this.col('wp_tokens')).deleteOne({ _id: id as never, ownerId: o })).deletedCount > 0; }
  async findTokenByHash(h: string) { return fromRow<TokenRec>(await (await this.col('wp_tokens')).findOne({ tokenHash: h })); }
  async touchToken(id: string, at: string) { await (await this.col('wp_tokens')).updateOne({ _id: id as never }, { $set: { lastUsedAt: at } }); }
}
