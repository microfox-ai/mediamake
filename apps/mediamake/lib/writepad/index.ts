/**
 * Writepad's cloud: MediaMake is to the Writepad desktop app what GitHub is to Git.
 *
 * Writepad (a Rust app, github.com/microfox-ai/rust-apps, apps/writepad) keeps every project as a folder of Markdown
 * files with a built-in, Git-like history on the writer's computer. Connecting a project to MediaMake makes a
 * repository here, in one of the writer's spaces; then Writepad pushes, fetches, pulls and clones like Git does with
 * GitHub, and the repository's branches, pull requests and collaborators work like GitHub's. The contract is
 * docs/cloud-api.md in the Writepad repo.
 *
 * - Repositories (`writepadRepos`) live in exactly one space (a `projects` document: personal, or a project space
 *   with members). The space's roles apply, plus direct shares with people (collaborators).
 * - Objects are files' bytes named by their sha256, stored privately in S3 once per repository (./storage); the
 *   `writepadObjects` collection records which ones a repository has, and their sizes count against the space
 *   owner's storage cap.
 * - Commits (`writepadCommits`) are checked on the way in: the id must be the sha256 of the canonical text
 *   (`canonical` below, the same text Writepad's `Commit::canonical` builds).
 * - Branches (`writepadRefs`) move only by compare-and-swap, like a push GitHub accepts.
 * - Pull requests (`writepadPulls`) are merged in the app (Writepad's three-way merge) and the server checks the merge,
 *   or on the web page when no document changed on both sides (./graph).
 * - Issues (`writepadIssues`) are talked about on the web pages only.
 *
 * The web pages (/app/writepad) read through ./browse, and name things for writers (./view).
 *
 * This file is pure: types, limits and rules. ./store talks to MongoDB, ./storage to S3, ./access decides who may.
 */
import { createHash } from 'crypto';

export const COLLECTIONS = {
  repos: 'writepadRepos',
  objects: 'writepadObjects',
  commits: 'writepadCommits',
  refs: 'writepadRefs',
  pulls: 'writepadPulls',
  issues: 'writepadIssues',
} as const;

export const DEFAULT_BRANCH = 'main';
/** Objects per request (to stay under the hosted function's body size), as ProjectSync does. */
export const MAX_OBJECTS_PER_REQUEST = 2000;
/** Commits per push request and per fetch page. */
export const MAX_COMMITS_PER_REQUEST = 500;
/** One presigned PUT; a bigger file would need a multipart upload. Writing is text: this is generous. */
export const MAX_OBJECT_BYTES = 200_000_000;
/** How long upload and download links last. */
export const LINK_TTL_SECONDS = 60 * 60;
export const OBJECT_CONTENT_TYPE = 'application/octet-stream';

// ---- Roles ----------------------------------------------------------------------------------------------------

export type RepoRole = 'owner' | 'admin' | 'editor' | 'viewer';
export type CollaboratorRole = Exclude<RepoRole, 'owner'>;
export const COLLABORATOR_ROLES: readonly CollaboratorRole[] = ['admin', 'editor', 'viewer'];

const RANK: Record<RepoRole, number> = { viewer: 1, editor: 2, admin: 3, owner: 4 };

/** The higher of two roles (a space role and a collaborator role), or null when there is neither. */
export function higherRole(a: RepoRole | null | undefined, b: RepoRole | null | undefined): RepoRole | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return RANK[a] >= RANK[b] ? a : b;
}

/** What a role may do: `read` (fetch, clone, comment), `write` (push, branches, pull requests), `admin` (rename,
 * people), `owner` (delete). */
export type Need = 'read' | 'write' | 'admin' | 'owner';
const NEEDED: Record<Need, RepoRole> = { read: 'viewer', write: 'editor', admin: 'admin', owner: 'owner' };

export function allows(role: RepoRole | null | undefined, need: Need): boolean {
  return !!role && RANK[role] >= RANK[NEEDED[need]];
}

// ---- Names ----------------------------------------------------------------------------------------------------

export const SHA256 = /^[0-9a-f]{64}$/;
export const isSha256 = (value: unknown): value is string => typeof value === 'string' && SHA256.test(value);

/** A branch name, as Writepad's `History::check_branch_name` checks it. The reason in words, or null when fine. */
export function branchNameProblem(name: unknown): string | null {
  if (typeof name !== 'string' || name.length === 0 || name.length > 100) return 'use 1 to 100 characters';
  if (!/^[A-Za-z0-9._/-]+$/.test(name)) return 'use letters, digits, - _ . and /';
  if (/^[-./]/.test(name) || /[./]$/.test(name) || name.includes('..') || name.includes('//')) {
    return "it can't start with - . or /, end with . or /, or contain .. or //";
  }
  return null;
}

/** A repository's name: 1 to 100 characters, no control characters, trimmed. */
export function cleanRepoName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const clean = name.replace(/\p{Cc}/gu, ' ').trim();
  return clean.length >= 1 && clean.length <= 100 ? clean : null;
}

// ---- Commits --------------------------------------------------------------------------------------------------

export interface FileEntry {
  sha256: string;
  size: number;
}

export interface Author {
  name: string;
  id?: string;
}

/** A Writepad commit, as Writepad sends and receives it. */
export interface Commit {
  id: string;
  parents: string[];
  author: Author;
  /** Milliseconds since 1970 (UTC). */
  time: number;
  message: string;
  files: Record<string, FileEntry>;
}

/** Byte order, as Rust's `BTreeMap<String, _>` sorts paths (not the locale's order). */
export function byteOrder(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

/** The exact text a commit's id is the sha256 of: Writepad's `Commit::canonical`. */
export function canonical(c: Omit<Commit, 'id'>): string {
  let out = 'writepad-commit 1\n';
  for (const p of c.parents) out += `parent ${p}\n`;
  out += `author ${c.author.name}\n`;
  if (c.author.id !== undefined && c.author.id !== null) out += `author-id ${c.author.id}\n`;
  out += `time ${c.time}\n`;
  for (const path of Object.keys(c.files).sort(byteOrder)) {
    const f = c.files[path];
    out += `file ${f.sha256} ${f.size} ${path}\n`;
  }
  out += '\n';
  out += c.message;
  return out;
}

export const commitId = (c: Omit<Commit, 'id'>) => createHash('sha256').update(canonical(c), 'utf8').digest('hex');

/** A commit from a request, checked for shape and id. The reason in words when it is not one. */
export function parseCommit(value: unknown): { commit: Commit } | { error: string } {
  const v = value as Partial<Commit> | null;
  if (!v || typeof v !== 'object') return { error: 'a commit must be an object' };
  if (!isSha256(v.id)) return { error: 'a commit id must be 64 lowercase hex characters' };
  if (!Array.isArray(v.parents) || !v.parents.every(isSha256) || v.parents.length > 8) {
    return { error: `commit ${v.id.slice(0, 8)}: parents must be commit ids` };
  }
  const author = v.author as Partial<Author> | undefined;
  if (!author || typeof author.name !== 'string' || (author.id !== undefined && typeof author.id !== 'string')) {
    return { error: `commit ${v.id.slice(0, 8)}: author must have a name` };
  }
  if (typeof v.time !== 'number' || !Number.isSafeInteger(v.time)) return { error: `commit ${v.id.slice(0, 8)}: time must be milliseconds` };
  if (typeof v.message !== 'string') return { error: `commit ${v.id.slice(0, 8)}: message must be text` };
  if (!v.files || typeof v.files !== 'object' || Array.isArray(v.files)) return { error: `commit ${v.id.slice(0, 8)}: files must be an object` };
  const files: Record<string, FileEntry> = {};
  for (const [path, entry] of Object.entries(v.files)) {
    const e = entry as Partial<FileEntry> | null;
    if (!path || path.includes('\n') || !e || !isSha256(e.sha256) || typeof e.size !== 'number' || !Number.isSafeInteger(e.size) || e.size < 0) {
      return { error: `commit ${v.id.slice(0, 8)}: file "${path.slice(0, 80)}" must have a sha256 and a size` };
    }
    files[path] = { sha256: e.sha256, size: e.size };
  }
  const commit: Commit = {
    id: v.id,
    parents: v.parents,
    author: author.id === undefined ? { name: author.name } : { name: author.name, id: author.id },
    time: v.time,
    message: v.message,
    files,
  };
  if (commitId(commit) !== commit.id) return { error: `commit ${v.id.slice(0, 8)} doesn't match its content: it was changed on the way` };
  return { commit };
}

/** The objects (sha256 → size) a set of commits uses. */
export function objectsOf(commits: Commit[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of commits) for (const f of Object.values(c.files)) out.set(f.sha256, f.size);
  return out;
}

/**
 * Orders a push: every parent must be in the repository already or come earlier in the request. Returns the
 * commits the repository doesn't have yet, in order, or the first one whose parent is missing.
 */
export function planPush(
  commits: Commit[],
  has: (id: string) => boolean,
): { add: Commit[] } | { missingParent: { commit: string; parent: string } } {
  const seen = new Set<string>();
  const add: Commit[] = [];
  for (const c of commits) {
    if (has(c.id) || seen.has(c.id)) continue;
    for (const p of c.parents) {
      if (!has(p) && !seen.has(p)) return { missingParent: { commit: c.id, parent: p } };
    }
    seen.add(c.id);
    add.push(c);
  }
  return { add };
}

// ---- Pull requests --------------------------------------------------------------------------------------------

export type PullState = 'open' | 'closed' | 'merged';
/** `merged`: the app merged it and pushed; `accept`: merge it here, for the web page. */
export type PullAction = 'comment' | 'approve' | 'request_changes' | 'close' | 'reopen' | 'edit' | 'merged' | 'accept';
export const PULL_ACTIONS: readonly PullAction[] = ['comment', 'approve', 'request_changes', 'close', 'reopen', 'edit', 'merged', 'accept'];

/**
 * Whether a caller with `role` (and `isAuthor` of the pull request) may take `action` on a pull request in
 * `state`. The reason in words when not, else null.
 */
export function pullActionProblem(action: PullAction, state: PullState, role: RepoRole | null, isAuthor: boolean): string | null {
  const editor = allows(role, 'write');
  switch (action) {
    case 'comment':
      return allows(role, 'read') ? null : 'You cannot see this project';
    case 'approve':
    case 'request_changes':
      if (!editor) return 'Only editors review suggestions';
      return state === 'open' ? null : 'This suggestion is not open';
    case 'close':
      if (!(editor || isAuthor)) return 'Only an editor or its author can close it';
      return state === 'open' ? null : 'This suggestion is not open';
    case 'reopen':
      if (!(editor || isAuthor)) return 'Only an editor or its author can reopen it';
      return state === 'closed' ? null : 'Only a closed suggestion can be opened again';
    case 'edit':
      if (!(editor || isAuthor)) return 'Only an editor or its author can edit it';
      return state === 'merged' ? 'An accepted suggestion cannot be edited' : null;
    case 'merged':
    case 'accept':
      if (!editor) return 'Only editors accept suggestions';
      return state === 'open' ? null : 'This suggestion is not open';
  }
}

// ---- Issues ----------------------------------------------------------------------------------------------------

export type IssueAction = 'comment' | 'close' | 'reopen' | 'edit';
export const ISSUE_ACTIONS: readonly IssueAction[] = ['comment', 'close', 'reopen', 'edit'];

/** Whether a caller may take `action` on an issue in `state`: anyone who can read opens one and comments; its author
 * and editors close, reopen and edit it. The reason in words when not, else null. */
export function issueActionProblem(action: IssueAction, state: 'open' | 'closed', role: RepoRole | null, isAuthor: boolean): string | null {
  if (!allows(role, 'read')) return 'You cannot see this project';
  if (action === 'comment') return null;
  if (!allows(role, 'write') && !isAuthor) return 'Only an editor or the person who wrote it can do that';
  if (action === 'close' && state === 'closed') return 'It is closed already';
  if (action === 'reopen' && state === 'open') return 'It is open already';
  return null;
}

/** A text field from a request: trimmed, at most `max` characters, or null when it isn't text. */
export function text(value: unknown, max: number): string | null {
  return typeof value === 'string' ? value.trim().slice(0, max) : null;
}
