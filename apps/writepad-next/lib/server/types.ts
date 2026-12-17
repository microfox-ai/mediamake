/** Data model. Nothing here knows about novels or songs: types and roles are user data. */
export type NodeKind = 'folder' | 'doc';

export interface NodeType { id: string; label: string }
export interface ContextRole { id: string; label: string; description?: string; /** Always offered to the AI first (e.g. a style guide), within the token budget. */ always?: boolean }
export interface ProjectSettings {
  nodeTypes: NodeType[]; contextRoles: ContextRole[];
  /** Plain-language instructions for the AI about this kind of writing (a novel's voice, a song's rhyme and meter). User data, like the roles: nothing in the code knows what a song is. */
  aiGuidance?: string;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  template: string;
  settings: ProjectSettings;
  createdAt: string;
  updatedAt: string;
}

export interface NodeRec {
  id: string;
  projectId: string;
  ownerId: string;
  /** Relative path inside the project, validated by the Rust engine. */
  path: string;
  /** Lower-cased NFC path: uniqueness key, so "A.md" and "a.md" cannot both exist (Git on Windows/macOS). */
  pathKey: string;
  kind: NodeKind;
  /** A user-defined node type id (see ProjectSettings.nodeTypes), or null. */
  type: string | null;
  /** A user-defined context role id (see ProjectSettings.contextRoles), or null. Applies to the folder/doc and everything below it. */
  contextRole: string | null;
  /** Marks the one document in its folder that the writer chose as the final variation. Absent = not final. */
  final?: boolean;
  content: string;
  hash: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}
export type NodeMeta = Omit<NodeRec, 'content'>;

export type AuthorKind = 'human' | 'ai' | 'agent';
export interface Author { kind: AuthorKind; name: string }

export interface RevisionRec {
  id: string;
  projectId: string;
  ownerId: string;
  nodeId: string;
  path: string;
  /** Document version this snapshot was taken at. */
  version: number;
  content: string;
  hash: string;
  author: Author;
  note: string;
  /** A named version, e.g. "Final". */
  label: string | null;
  /** Autosave snapshots collapse into one another; named/manual ones never do. */
  auto: boolean;
  createdAt: string;
}

export interface AiSettings {
  preferredProvider: 'anthropic' | 'openai' | 'google' | null;
  model: string;
  autocompleteModel: string;
  alternativesModel: string;
  /** Encrypted provider keys (AES-256-GCM envelopes). Never leave the server. */
  keys: Partial<Record<'anthropic' | 'openai' | 'google', { enc: string; last4: string; savedAt: string }>>;
}
export interface UserSettingsRec { ownerId: string; ai: AiSettings; updatedAt: string }

export interface TokenRec {
  id: string;
  ownerId: string;
  name: string;
  /** SHA-256 of the token; the token itself is shown once and never stored. */
  tokenHash: string;
  createdAt: string;
  lastUsedAt: string | null;
}
