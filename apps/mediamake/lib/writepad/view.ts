/**
 * What the Writepad pages (/app/writepad) and their routes share. Pure, with nothing from Node, so the browser can
 * use it too.
 *
 * Writers read plain words, the same ones as in the Writepad app:
 *
 * | GitHub, and this code | The pages |
 * |---|---|
 * | repository | project |
 * | branch (`main`) | draft (the main draft) |
 * | commit | revision |
 * | issue | note |
 * | pull request, merge | suggestion, accept |
 */
import type { PullState, RepoRole } from '.';

export const MAIN = 'main';

/** How a branch is named to the writer. */
export const draftName = (branch: string) => (branch === MAIN ? 'Main draft' : branch);

/** A document's name as the pages show it: "Chapter 1", not "Chapter 1.md". */
export const documentName = (path: string) => (path.split('/').pop() ?? path).replace(/\.md$/i, '');

export interface Person {
  id: string;
  name: string;
}

export interface RevisionView {
  id: string;
  message: string;
  author: { name: string };
  /** Milliseconds since 1970. */
  time: number;
}

export interface FileView {
  path: string;
  size: number;
  /** The revision that last changed it (left out when it is further back than the page looks). */
  changed?: RevisionView;
}

export interface BrowseView {
  draft: string;
  head: RevisionView | null;
  files: FileView[];
}

export interface DocumentView {
  path: string;
  draft: string;
  size: number;
  kind: 'markdown' | 'text' | 'image' | 'other';
  /** Safe HTML, for Markdown. */
  html?: string;
  text?: string;
  /** A picture's signed link. */
  url?: string;
  words?: number;
}

export interface DraftView {
  name: string;
  head: RevisionView | null;
  /** Revisions it has that the main draft lacks, and the other way round. */
  ahead: number;
  behind: number;
  /** Its open suggestion, when there is one. */
  suggestion?: number;
}

export interface CommentView {
  id: string;
  author: Person;
  body: string;
  createdAt: string;
}

export interface NoteView {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  author: Person;
  /** The person looking wrote it: they may close it, whatever their role. */
  mine: boolean;
  createdAt: string;
  updatedAt: string;
  comments: CommentView[];
}

export interface SuggestionView {
  number: number;
  title: string;
  body: string;
  head: string;
  base: string;
  state: PullState;
  author: Person;
  createdAt: string;
  updatedAt: string;
  mergedAt?: string;
  comments: CommentView[];
  reviews: { author: Person; state: 'approved' | 'changes_requested'; body: string; createdAt: string }[];
}

export interface ChangeView {
  path: string;
  change: 'added' | 'modified' | 'deleted' | 'renamed';
  /** The old path, for a rename. */
  from?: string;
  before?: string;
  after?: string;
  /** Not a text, or too long to show: the texts are left out. */
  hidden?: boolean;
}

export interface ProjectView {
  id: string;
  name: string;
  description: string;
  spaceId: string;
  spaceName: string;
  personal: boolean;
  defaultBranch: string;
  role: RepoRole;
  updatedAt: string;
  pushedAt?: string;
  branches: { name: string; commit: string }[];
}

/** A project with what its tabs count. */
export interface ProjectSummary extends ProjectView {
  openNotes: number;
  openSuggestions: number;
}

/**
 * The link "Edit in Writepad" follows: the computer hands it to the Writepad app, which opens the same document of
 * the same draft in its editor (rust-apps, apps/writepad/crates/cloud/src/open_link.rs).
 */
export function editLink(project: string, draft?: string, path?: string): string {
  const query = [['project', project], ['draft', draft], ['path', path]]
    .filter((pair): pair is [string, string] => !!pair[1])
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  return `writepad://open?${query}`;
}

/** One line of a folder as the Files tab lists it. */
export interface FolderRow {
  name: string;
  path: string;
  folder: boolean;
  changed?: RevisionView;
}

/** What is directly in `dir` ("" for the top): folders first, then files, "Chapter 2" before "Chapter 10". */
export function folderRows(files: FileView[], dir: string): FolderRow[] {
  const prefix = dir ? `${dir}/` : '';
  const rows = new Map<string, FolderRow>();
  for (const file of files) {
    if (!file.path.startsWith(prefix)) continue;
    const rest = file.path.slice(prefix.length);
    const slash = rest.indexOf('/');
    const name = slash < 0 ? rest : rest.slice(0, slash);
    const key = `${slash < 0 ? 'f' : 'd'}:${name}`;
    const row = rows.get(key);
    if (!row) rows.set(key, { name, path: prefix + name, folder: slash >= 0, changed: file.changed });
    // a folder was last changed when the newest thing in it was
    else if ((file.changed?.time ?? 0) > (row.changed?.time ?? 0)) row.changed = file.changed;
  }
  return [...rows.values()].sort(
    (a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  );
}

/** The project's settings file: the app's business, not a document. */
export const SETTINGS_FILE = 'writepad.toml';
