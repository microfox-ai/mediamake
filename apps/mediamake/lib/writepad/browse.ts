/**
 * What the Writepad pages read (/app/writepad): a draft's files, one document, the drafts, and what a suggestion
 * changes. Reading only: writing is done in the Writepad app, which "Edit in Writepad" opens.
 */
import type { Db } from 'mongodb';
import { createViewUrl } from '@/lib/projectsync/storage';
import { readmeHtml } from '@/lib/space/readme';
import { branchNameProblem } from '.';
import { ancestors, aheadBehind, diffFiles, mergeBase, newestFirst, type Files, type Graph } from './graph';
import { fail } from './http';
import { objectKey, readUrl } from './storage';
import { commits, getPull, issues, pulls, refs, type CommitDoc, type RepoDoc } from './store';
import { MAIN, SETTINGS_FILE, type BrowseView, type ChangeView, type DocumentView, type DraftView, type FileView, type ProjectSummary, type RevisionView } from './view';

type Meta = Pick<CommitDoc, 'id' | 'parents' | 'author' | 'time' | 'message'>;

/** Revisions the pages look through; a longer history still opens, its oldest part uncounted. */
const MAX_GRAPH = 20_000;
/** Revisions whose files are compared to say when each file last changed. */
const LOOK_BACK = 300;
/** A longer text is not sent to the page. */
const MAX_TEXT = 1_000_000;
const MAX_DIFF_TEXT = 200_000;
const MAX_DIFF_FILES = 100;

const IMAGES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const TEXTS = new Set(['md', 'markdown', 'txt', 'csv', 'json', 'toml', 'yml', 'yaml']);
const extension = (path: string) => (/\.([a-z0-9]+)$/i.exec(path)?.[1] ?? '').toLowerCase();

/** Every revision of the repository, without its files. */
export async function graphOf(db: Db, repoId: string): Promise<Graph<Meta>> {
  const docs = await commits(db)
    .find({ repoId }, { projection: { _id: 0, id: 1, parents: 1, author: 1, time: 1, message: 1 } })
    .sort({ seq: -1 })
    .limit(MAX_GRAPH)
    .toArray();
  return new Map(docs.map(d => [d.id, d as Meta]));
}

const revision = (c: Meta | undefined): RevisionView | null =>
  c ? { id: c.id, message: c.message, author: { name: c.author.name }, time: c.time } : null;

/** The files of a revision, by path (none for no revision). */
export async function filesOf(db: Db, repoId: string, id: string | null): Promise<Files> {
  if (!id) return {};
  const doc = await commits(db).findOne({ _id: `${repoId}:${id}` }, { projection: { files: 1 } });
  return Object.fromEntries((doc?.files ?? []).map(f => [f.path, { sha256: f.sha256, size: f.size }]));
}

/** The draft asked for (the main one by default) and the revision it is at. */
async function draftHead(db: Db, repo: RepoDoc, draft: string | null) {
  const name = draft || repo.defaultBranch;
  if (branchNameProblem(name)) fail(404, 'no_branch', 'There is no such draft');
  const ref = await refs(db).findOne({ _id: `${String(repo._id)}:${name}` });
  // a project connected a moment ago has no main draft until its first Sync
  if (!ref && name !== repo.defaultBranch) fail(404, 'no_branch', `There is no draft called "${name}"`);
  return { name, commit: ref?.commit ?? null };
}

/** The project's page: what its tabs count. */
export async function summary<T extends object>(db: Db, repo: RepoDoc, view: T): Promise<T & Pick<ProjectSummary, 'openNotes' | 'openSuggestions'>> {
  const open = { repoId: String(repo._id), state: 'open' as const };
  const [openNotes, openSuggestions] = await Promise.all([issues(db).countDocuments(open), pulls(db).countDocuments(open)]);
  return { ...view, openNotes, openSuggestions };
}

/** A draft's files, each with the revision that last changed it. */
export async function browse(db: Db, repo: RepoDoc, draft: string | null): Promise<BrowseView> {
  const repoId = String(repo._id);
  const { name, commit } = await draftHead(db, repo, draft);
  if (!commit) return { draft: name, head: null, files: [] };
  const [graph, now] = await Promise.all([graphOf(db, repoId), filesOf(db, repoId, commit)]);
  const files: FileView[] = Object.entries(now)
    .filter(([path]) => path !== SETTINGS_FILE)
    .map(([path, f]) => ({ path, size: f.size }));

  // walk back from the draft's head until every file's last change is found
  const waiting = new Map(files.map(f => [f.path, f]));
  const walk = newestFirst(graph, commit).slice(0, LOOK_BACK);
  const loaded = new Map<string, Files>([[commit, now]]);
  for (let i = 0; i < walk.length && waiting.size; i += 40) {
    const batch = walk.slice(i, i + 40);
    const need = [...new Set(batch.flatMap(c => [c.id, ...c.parents]))].filter(id => !loaded.has(id));
    const docs = await commits(db)
      .find({ _id: { $in: need.map(id => `${repoId}:${id}`) } }, { projection: { id: 1, files: 1 } })
      .toArray();
    for (const d of docs) loaded.set(d.id, Object.fromEntries(d.files.map(f => [f.path, { sha256: f.sha256, size: f.size }])));
    for (const c of batch) {
      const mine = loaded.get(c.id) ?? {};
      for (const [path, file] of waiting) {
        // only while it is still the file the draft has now
        if (mine[path]?.sha256 !== now[path].sha256) continue;
        const kept = c.parents.some(p => loaded.get(p)?.[path]?.sha256 === now[path].sha256);
        if (kept) continue;
        file.changed = revision(c) ?? undefined;
        waiting.delete(path);
      }
    }
  }
  return { draft: name, head: revision(graph.get(commit)), files };
}

async function textOf(repoId: string, sha256: string): Promise<string | null> {
  const res = await fetch(await readUrl(repoId, sha256), { cache: 'no-store' });
  if (!res.ok) throw new Error(`storage answered ${res.status}`);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(await res.arrayBuffer());
  } catch {
    return null; // not a text
  }
}

/** One document of a draft, to read. */
export async function document(db: Db, repo: RepoDoc, draft: string | null, path: string | null): Promise<DocumentView> {
  const repoId = String(repo._id);
  const { name, commit } = await draftHead(db, repo, draft);
  const file = path ? (await filesOf(db, repoId, commit))[path] : undefined;
  if (!path || !file) return fail(404, 'no_file', `This draft has no "${path ?? ''}"`);
  const view = { path, draft: name, size: file.size };
  const ext = extension(path);
  if (IMAGES[ext]) return { ...view, kind: 'image', url: await createViewUrl(objectKey(repoId, file.sha256), IMAGES[ext]) };
  if (!TEXTS.has(ext) || file.size > MAX_TEXT) return { ...view, kind: 'other' };
  const text = await textOf(repoId, file.sha256);
  if (text === null) return { ...view, kind: 'other' };
  const words = text.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
  if (ext !== 'md' && ext !== 'markdown') return { ...view, kind: 'text', text, words };
  // raw HTML and unsafe links in what someone wrote never reach the page (lib/space/readme)
  return { ...view, kind: 'markdown', text, words, html: await readmeHtml(text, undefined) };
}

/** Every draft: its last revision and how far it is from the main one. The main draft first, then the newest. */
export async function drafts(db: Db, repo: RepoDoc): Promise<DraftView[]> {
  const repoId = String(repo._id);
  const [graph, all, open] = await Promise.all([
    graphOf(db, repoId),
    refs(db).find({ repoId }).toArray(),
    pulls(db).find({ repoId, state: 'open' }, { projection: { number: 1, head: 1 } }).toArray(),
  ]);
  const main = all.find(r => r.name === repo.defaultBranch)?.commit ?? null;
  return all
    .map(r => ({
      name: r.name,
      head: revision(graph.get(r.commit)),
      ...(r.name === repo.defaultBranch ? { ahead: 0, behind: 0 } : aheadBehind(graph, r.commit, main)),
      suggestion: open.find(p => p.head === r.name)?.number,
    }))
    .sort((a, b) => Number(b.name === MAIN) - Number(a.name === MAIN) || (b.head?.time ?? 0) - (a.head?.time ?? 0));
}

/**
 * What a suggestion changes, document by document, from where its draft parted from the one it goes into. Once it is
 * accepted that draft holds it, so it is compared with how the draft was before.
 */
export async function suggestionChanges(db: Db, repo: RepoDoc, number: number): Promise<{ changes: ChangeView[]; more: number }> {
  const repoId = String(repo._id);
  const [pull, graph] = await Promise.all([getPull(db, repo, number), graphOf(db, repoId)]);
  const at = async (name: string) => (await refs(db).findOne({ _id: `${repoId}:${name}` }))?.commit ?? null;
  const head = (pull.state === 'open' ? await at(pull.head) : pull.headCommit) ?? pull.headCommit ?? null;
  if (!head) return fail(404, 'no_branch', `The draft "${pull.head}" isn't on MediaMake any more`);
  const merge = pull.mergeCommit ? graph.get(pull.mergeCommit) : undefined;
  let base = merge && merge.parents.length > 1 ? merge.parents[0] : await at(pull.base);
  if (!base || ancestors(graph, base).has(head)) base = pull.openedAt ?? graph.get(head)?.parents[0] ?? null;
  const start = base ? mergeBase(graph, base, head) : null;
  const [before, after] = await Promise.all([filesOf(db, repoId, start), filesOf(db, repoId, head)]);
  const all = diffFiles(before, after).filter(c => c.path !== SETTINGS_FILE);
  const shown = all.slice(0, MAX_DIFF_FILES);
  const changes: ChangeView[] = [];
  for (let i = 0; i < shown.length; i += 8) {
    changes.push(
      ...(await Promise.all(
        shown.slice(i, i + 8).map(async (c): Promise<ChangeView> => {
          const [old, now] = [before[c.from ?? c.path], after[c.path]];
          if (!TEXTS.has(extension(c.path)) || [old, now].some(f => (f?.size ?? 0) > MAX_DIFF_TEXT)) return { ...c, hidden: true };
          const [was, is] = await Promise.all([old ? textOf(repoId, old.sha256) : '', now ? textOf(repoId, now.sha256) : '']);
          return was === null || is === null ? { ...c, hidden: true } : { ...c, before: was, after: is };
        }),
      )),
    );
  }
  return { changes, more: all.length - shown.length };
}
