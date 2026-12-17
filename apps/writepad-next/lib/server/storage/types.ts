import type { NodeMeta, NodeRec, Project, RevisionRec, TokenRec, UserSettingsRec } from '../types';

export class StorageConflict extends Error {
  constructor(message = 'already exists') { super(message); this.name = 'StorageConflict'; }
}

export type SaveContentResult =
  | { ok: true; node: NodeRec }
  | { ok: false; reason: 'not_found' }
  | { ok: false; reason: 'stale'; current: NodeRec };

/**
 * Persistence. EVERY method takes the owner id and filters by it, so a caller can
 * never reach another user's rows even by guessing ids. Adapters: file (durable
 * local JSON) and MongoDB. Both pass the same conformance tests.
 */
export interface Storage {
  /** Cheap round trip to the store, for the readiness probe. Throws when the store cannot be reached. */
  ping(): Promise<void>;

  // projects
  listProjects(ownerId: string): Promise<Project[]>;
  getProject(ownerId: string, id: string): Promise<Project | null>;
  insertProject(p: Project): Promise<void>;
  updateProject(ownerId: string, id: string, patch: Partial<Pick<Project, 'name' | 'description' | 'settings' | 'updatedAt'>>): Promise<Project | null>;
  /** Deletes the project with its nodes and revisions. */
  deleteProject(ownerId: string, id: string): Promise<boolean>;

  // nodes
  listNodes(ownerId: string, projectId: string): Promise<NodeMeta[]>;
  listNodesWithContent(ownerId: string, projectId: string): Promise<NodeRec[]>;
  /** How many nodes the project has, without reading them. */
  countNodes(ownerId: string, projectId: string): Promise<number>;
  /** Only the nodes whose path key is in `pathKeys` (an unindexed project listing is O(n); this is O(keys)). */
  getNodesByPathKeys(ownerId: string, projectId: string, pathKeys: string[]): Promise<NodeMeta[]>;
  getNode(ownerId: string, projectId: string, id: string): Promise<NodeRec | null>;
  getNodeByPath(ownerId: string, projectId: string, path: string): Promise<NodeRec | null>;
  /** Throws StorageConflict when the path (case-insensitive) already exists. */
  insertNode(n: NodeRec): Promise<void>;
  updateNodeMeta(ownerId: string, projectId: string, id: string, patch: Partial<Pick<NodeRec, 'type' | 'contextRole' | 'updatedAt' | 'final'>>): Promise<NodeRec | null>;
  /** Writes content only if `version` still equals `expectedVersion` (atomic compare-and-set). */
  saveContent(ownerId: string, projectId: string, id: string, expectedVersion: number, next: { content: string; hash: string; updatedAt: string }): Promise<SaveContentResult>;
  /** Renames `from` and everything below it to `to`. Callers check for collisions first. */
  moveSubtree(ownerId: string, projectId: string, from: string, to: string, updatedAt: string): Promise<number>;
  /** Deletes `path` and everything below it; returns the removed node ids. */
  deleteSubtree(ownerId: string, projectId: string, path: string): Promise<string[]>;

  // revisions
  insertRevision(r: RevisionRec): Promise<void>;
  listRevisions(ownerId: string, projectId: string, nodeId: string): Promise<Omit<RevisionRec, 'content'>[]>;
  getRevision(ownerId: string, projectId: string, id: string): Promise<RevisionRec | null>;
  latestRevision(ownerId: string, projectId: string, nodeId: string): Promise<RevisionRec | null>;
  replaceRevision(ownerId: string, projectId: string, id: string, patch: Pick<RevisionRec, 'version' | 'content' | 'hash' | 'author'>): Promise<void>;
  setRevisionLabel(ownerId: string, projectId: string, id: string, label: string | null): Promise<boolean>;

  // user settings and access tokens
  getUserSettings(ownerId: string): Promise<UserSettingsRec | null>;
  putUserSettings(s: UserSettingsRec): Promise<void>;
  insertToken(t: TokenRec): Promise<void>;
  listTokens(ownerId: string): Promise<TokenRec[]>;
  deleteToken(ownerId: string, id: string): Promise<boolean>;
  findTokenByHash(tokenHash: string): Promise<TokenRec | null>;
  touchToken(id: string, at: string): Promise<void>;
}
