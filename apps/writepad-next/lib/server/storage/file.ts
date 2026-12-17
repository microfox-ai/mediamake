import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { NodeMeta, NodeRec, Project, RevisionRec, TokenRec, UserSettingsRec } from '../types';
import { StorageConflict, type SaveContentResult, type Storage } from './types';

interface Db {
  projects: Project[];
  nodes: NodeRec[];
  revisions: RevisionRec[];
  settings: UserSettingsRec[];
  tokens: TokenRec[];
}

const meta = ({ content: _content, ...rest }: NodeRec): NodeMeta => rest;
const under = (p: string, root: string) => p === root || p.startsWith(root + '/');

/**
 * Durable local storage: one JSON file, written atomically (temp file + rename)
 * after every change. Meant for development and single-user local use; use MongoDB
 * for anything shared. Single process only (no cross-process locking).
 */
export class FileStorage implements Storage {
  private db: Db;
  private file: string;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'writepad-db.json');
    this.db = existsSync(this.file)
      ? { projects: [], nodes: [], revisions: [], settings: [], tokens: [], ...JSON.parse(readFileSync(this.file, 'utf8')) }
      : { projects: [], nodes: [], revisions: [], settings: [], tokens: [] };
  }

  private persist() {
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.db));
    renameSync(tmp, this.file);
  }
  private clone<T>(v: T): T { return structuredClone(v); }

  // Every method below is synchronous inside, so each call is atomic in this process.
  async ping() { /* the file adapter lives in this process: if we are running, it is reachable */ }

  async listProjects(o: string) { return this.clone(this.db.projects.filter((p) => p.ownerId === o).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); }
  async getProject(o: string, id: string) { return this.clone(this.db.projects.find((p) => p.ownerId === o && p.id === id) ?? null); }
  async insertProject(p: Project) { this.db.projects.push(this.clone(p)); this.persist(); }
  async updateProject(o: string, id: string, patch: Partial<Project>) {
    const p = this.db.projects.find((x) => x.ownerId === o && x.id === id);
    if (!p) return null;
    Object.assign(p, this.clone(patch)); this.persist();
    return this.clone(p);
  }
  async deleteProject(o: string, id: string) {
    const before = this.db.projects.length;
    this.db.projects = this.db.projects.filter((p) => !(p.ownerId === o && p.id === id));
    if (this.db.projects.length === before) return false;
    this.db.nodes = this.db.nodes.filter((n) => !(n.ownerId === o && n.projectId === id));
    this.db.revisions = this.db.revisions.filter((r) => !(r.ownerId === o && r.projectId === id));
    this.persist();
    return true;
  }

  private nodesOf(o: string, pid: string) { return this.db.nodes.filter((n) => n.ownerId === o && n.projectId === pid); }
  async countNodes(o: string, pid: string) { return this.nodesOf(o, pid).length; }
  async getNodesByPathKeys(o: string, pid: string, keys: string[]) { const want = new Set(keys); return this.nodesOf(o, pid).filter((n) => want.has(n.pathKey)).map((n) => this.clone(meta(n))); }
  async listNodes(o: string, pid: string) { return this.nodesOf(o, pid).map((n) => this.clone(meta(n))).sort((a, b) => a.path.localeCompare(b.path)); }
  async listNodesWithContent(o: string, pid: string) { return this.clone(this.nodesOf(o, pid)); }
  async getNode(o: string, pid: string, id: string) { return this.clone(this.nodesOf(o, pid).find((n) => n.id === id) ?? null); }
  async getNodeByPath(o: string, pid: string, p: string) { return this.clone(this.nodesOf(o, pid).find((n) => n.path === p) ?? null); }
  async insertNode(n: NodeRec) {
    if (this.nodesOf(n.ownerId, n.projectId).some((x) => x.pathKey === n.pathKey)) throw new StorageConflict();
    this.db.nodes.push(this.clone(n)); this.persist();
  }
  async updateNodeMeta(o: string, pid: string, id: string, patch: Partial<NodeRec>) {
    const n = this.nodesOf(o, pid).find((x) => x.id === id);
    if (!n) return null;
    Object.assign(n, this.clone(patch)); this.persist();
    return this.clone(n);
  }
  async saveContent(o: string, pid: string, id: string, expected: number, next: { content: string; hash: string; updatedAt: string }): Promise<SaveContentResult> {
    const n = this.nodesOf(o, pid).find((x) => x.id === id && x.kind === 'doc');
    if (!n) return { ok: false, reason: 'not_found' };
    if (n.version !== expected) return { ok: false, reason: 'stale', current: this.clone(n) };
    n.content = next.content; n.hash = next.hash; n.updatedAt = next.updatedAt; n.version += 1;
    this.persist();
    return { ok: true, node: this.clone(n) };
  }
  async moveSubtree(o: string, pid: string, from: string, to: string, updatedAt: string) {
    let count = 0;
    for (const n of this.nodesOf(o, pid)) {
      if (!under(n.path, from)) continue;
      n.path = to + n.path.slice(from.length);
      n.pathKey = n.path.normalize('NFC').toLowerCase();
      n.updatedAt = updatedAt; count++;
    }
    if (count) this.persist();
    return count;
  }
  async deleteSubtree(o: string, pid: string, p: string) {
    const gone = this.nodesOf(o, pid).filter((n) => under(n.path, p)).map((n) => n.id);
    if (gone.length) {
      const set = new Set(gone);
      this.db.nodes = this.db.nodes.filter((n) => !(n.ownerId === o && n.projectId === pid && set.has(n.id)));
      this.persist();
    }
    return gone;
  }

  private revs(o: string, pid: string) { return this.db.revisions.filter((r) => r.ownerId === o && r.projectId === pid); }
  async insertRevision(r: RevisionRec) { this.db.revisions.push(this.clone(r)); this.persist(); }
  async listRevisions(o: string, pid: string, nodeId: string) {
    return this.revs(o, pid).filter((r) => r.nodeId === nodeId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.version - a.version)
      .map(({ content: _c, ...rest }) => this.clone(rest));
  }
  async getRevision(o: string, pid: string, id: string) { return this.clone(this.revs(o, pid).find((r) => r.id === id) ?? null); }
  async latestRevision(o: string, pid: string, nodeId: string) {
    const list = this.revs(o, pid).filter((r) => r.nodeId === nodeId).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.version - a.version);
    return this.clone(list[0] ?? null);
  }
  async replaceRevision(o: string, pid: string, id: string, patch: Partial<RevisionRec>) {
    const r = this.revs(o, pid).find((x) => x.id === id);
    if (r) { Object.assign(r, this.clone(patch)); this.persist(); }
  }
  async setRevisionLabel(o: string, pid: string, id: string, label: string | null) {
    const r = this.revs(o, pid).find((x) => x.id === id);
    if (!r) return false;
    r.label = label; if (label) r.auto = false;
    this.persist();
    return true;
  }

  async getUserSettings(o: string) { return this.clone(this.db.settings.find((s) => s.ownerId === o) ?? null); }
  async putUserSettings(s: UserSettingsRec) {
    this.db.settings = [...this.db.settings.filter((x) => x.ownerId !== s.ownerId), this.clone(s)];
    this.persist();
  }
  async insertToken(t: TokenRec) { this.db.tokens.push(this.clone(t)); this.persist(); }
  async listTokens(o: string) { return this.clone(this.db.tokens.filter((t) => t.ownerId === o)); }
  async deleteToken(o: string, id: string) {
    const before = this.db.tokens.length;
    this.db.tokens = this.db.tokens.filter((t) => !(t.ownerId === o && t.id === id));
    if (this.db.tokens.length === before) return false;
    this.persist(); return true;
  }
  async findTokenByHash(h: string) { return this.clone(this.db.tokens.find((t) => t.tokenHash === h) ?? null); }
  async touchToken(id: string, at: string) {
    const t = this.db.tokens.find((x) => x.id === id);
    if (t) { t.lastUsedAt = at; this.persist(); }
  }
}
