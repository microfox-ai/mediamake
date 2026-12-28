'use client';

import { create } from 'zustand';
import { toast } from 'sonner';
import { isAbortError } from '@/lib/local-media/file-access';
import { getFolderSupport, getSubdir, listFileNames, pickFolder, readFileIn, readJsonIn, removeFileIn, requestReadWrite, writeFileIn } from '@/lib/revisions/fs';
import { openDevFolder } from '@/lib/stem-player/dev-folder';
import { waveformPeaks } from '@/lib/stem-player/loudness';
import {
  changeCount,
  instructionsOf,
  linesOf,
  MIN_RANGE,
  momentAt,
  rangeContext,
  revisionFileName,
  revisionIdOf,
  revisionNumber,
  revisionsDirOf,
  revisedWords,
  revisionContent,
  revisionToMarkdown,
  scanSongs,
  TRIM_TO,
  wordNear,
  wordsOf,
} from '@/lib/transcript-cleaner/transcript';
import { droppedText, rebaseRevision, sameStamp, stampOf } from '@/lib/transcript-cleaner/rebase';
import { joinLine, relinedMoves, splitLine, withLineTexts, type Caret, type Relining, type ReliningResult } from '@/lib/transcript-cleaner/lines';
import { CLEAN_FILE, type CleanMark, type LineMove, type Mark, type MarkKind, type MissingRange, type SongEntry, type TLine, type TranscriptFile, type TranscriptRevision, type TranscriptStamp, type TWord } from '@/lib/transcript-cleaner/types';
import { applyRevision, transcriptText, writableCount } from '@/lib/transcript-cleaner/apply';
import { captionsFile, trackLyricsFile } from '@/lib/transcript-cleaner/references';
import {
  caughtUp,
  CLEAN_KEY,
  cleanMarkOf,
  matchSongs,
  playedOf,
  sha256Hex,
  songName,
  songOfEntry,
  syncOf,
  type CloudCleanMark,
  type LibraryCollection,
  type LibraryPlace,
  type LibraryRef,
  type LibrarySong,
  type SyncInfo,
} from '@/lib/transcript-cleaner/library';
import { browserFolder, dryRun, LibraryError, listSongs, readSong, saveEntry, songCollections, uploadTranscript, whoAmI, type Me, type SaveBody } from './library-client';

/*
 * State for /transcript-cleaner: the opened folder and the songs in it (and which are marked clean), the song being
 * cleaned (its words, lines, audio and waveform), playback and the stretch selected on the timeline (looped or not),
 * the open revision (marks, stretches where words are missing, moved words, and words deleted,
 * rewritten, pushed to another line, and lines split or joined), the caret in the song's lines and the undo of word
 * edits, and saving that revision beside the transcript. The transcript file itself is never written: Claude applies a
 * revision when the user pastes it.
 */

export type Support = 'checking' | 'ok' | 'insecure' | 'browser';
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const PEAKS_PER_SECOND = 100;
/** The shortest a word can be dragged to. */
export const MIN_WORD = 0.04;
export const RATES = [0.5, 0.75, 1];
export const SPANS = [3, 5, 8, 12, 20, 40];
/** Where the playhead sits in the timeline while it follows the song (share of the width). */
export const FOLLOW_AT = 0.3;

interface Root {
  handle: FileSystemDirectoryHandle;
  name: string;
  /** Absolute path when opened by path through the dev server. */
  path?: string;
  /**
   * Set when the songs are a Cloud Library collection's (Open library): `handle` is then the Cleaner's folder in this
   * browser's private storage, where each song's transcript, master and revisions are kept while it is cleaned.
   */
  library?: LibraryPlace;
}

/** A folder's songs against a Songs collection: whether each one's transcript is the one in its entry. */
export interface SyncView {
  /** The collection compared with; null when none fits or the user turned it off. */
  with: LibraryCollection | null;
  bySong: Record<string, SyncInfo>;
  checking: boolean;
  error?: string;
}

/**
 * A change to a Library entry the user asked for (Save to Library, Mark clean), shown before it is made: the Library's
 * own sentence from a dry run, and what the screen writes. Nothing changes until `confirmCloud`.
 */
export interface CloudAsk {
  kind: 'save' | 'clean' | 'unclean';
  /** A save that also marks the new transcript clean. */
  markClean: boolean;
  /** What is being done ("Uploading…"), or null. */
  busy: string | null;
  ask?: string;
  /** What the save writes into the transcript, in words. */
  summary?: string[];
  /** What stays in the next revision (marks, missing stretches) and edits left out. */
  notes?: string[];
  warnings?: string[];
  error?: string;
  /** The entry changed since the song was opened: read it again first. */
  stale?: boolean;
  body?: SaveBody;
  /** The new transcript a save uploads. */
  text?: string;
  /** What the revision said when the save was planned: an edit made while it is asked is asked again. */
  planned?: string;
}

/** What plays of a Library song (its preview, else its master), kept beside its transcript in the browser: which file it is. */
const AUDIO_META = 'master.json';

export interface OpenSong {
  entry: SongEntry;
  dir: FileSystemDirectoryHandle;
  doc: TranscriptFile;
  /** The words as the transcript has them (text, line, times), by index. */
  base: TWord[];
  /** The times as the transcript has them, by word index. */
  original: Record<number, { start: number; end: number }>;
  url: string | null;
  duration: number;
  peaks: Float32Array | null;
  /** The number the next new revision gets. */
  nextRev: number;
  /** The transcript as it was opened: its words' stamp, and when the file was last changed. */
  stamp: TranscriptStamp;
  modified: number;
}

/** Where a word's text box opens: on the stage, on the timeline, or in the song's lines. */
export type EditWhere = 'stage' | 'timeline' | 'lines';

/** The word edits a revision holds, as they were before an edit: what ⌘Z puts back (times and marks are not in it). */
interface Snapshot {
  label: string;
  deleted: TranscriptRevision['deleted'];
  rewrites: TranscriptRevision['rewrites'];
  lineMoves: TranscriptRevision['lineMoves'];
  lineEdits: TranscriptRevision['lineEdits'];
  caret: Caret | null;
}

const UNDO_LIMIT = 200;

export interface TimeChange {
  i: number;
  start: number;
  end: number;
}

interface State {
  support: Support;
  /** The browser has the folder picker (Chrome, Edge): Open a folder. Without it, the Library and a folder by its path still open. */
  canPick: boolean;
  root: Root | null;
  songs: SongEntry[];
  scanning: { done: number; total: number } | null;
  filter: string;
  song: OpenSong | null;
  loading: string | null;
  error: string | null;
  /** The words with any times changed on the timeline. */
  words: TWord[];
  lines: TLine[];
  time: number;
  playing: boolean;
  rate: number;
  /** Words show this far ahead of the sound (seconds): eyes read first, then hear. Display only. */
  lead: number;
  /** Seconds the timeline shows. */
  span: number;
  /** Where the timeline starts when it doesn't follow the playhead (paused and panned). */
  viewStart: number | null;
  selected: number | null;
  /** The stretch selected on the timeline (dragged on the waveform, ⇧-dragged anywhere, or set with I and O). */
  range: { start: number; end: number } | null;
  /** The selected stretch plays over and over. */
  looping: boolean;
  /** The text caret in the song's lines (shown while they have the focus): before a word, or after a line's last one. */
  caret: Caret | null;
  /** The word whose text is being rewritten, and where its text box is. */
  editing: { i: number; where: EditWhere } | null;
  /** Word edits to undo (latest last) and to redo. */
  undoStack: Snapshot[];
  redoStack: Snapshot[];
  revision: TranscriptRevision | null;
  focusMark: string | null;
  saveState: SaveState;
  shortcutsOpen: boolean;
  /** Who is signed in, and whether their membership opens the Cloud Library: undefined while it is asked, null signed out. */
  me: Me | null | undefined;
  /** The Songs collections the account can open, once asked for (Open library, sync status). */
  collections: LibraryCollection[] | null;
  collectionsError: string | null;
  /** For a folder's songs: whether each transcript is the one in its Songs entry. */
  sync: SyncView | null;
  /** A change to a Library entry waiting for the person's yes (Save to Library, the clean mark). */
  cloud: CloudAsk | null;

  init: () => void;
  loadCollections: (force?: boolean) => Promise<LibraryCollection[]>;
  /** Open a Songs collection's songs from the Cloud Library, and one of them (its slug) when named. */
  openLibrary: (c: Pick<LibraryCollection, 'space' | 'collection'>, song?: string | null) => Promise<void>;
  /** Compare the folder's songs with this collection (null: stop comparing). */
  compareWith: (c: LibraryCollection | null) => Promise<void>;
  refreshSync: () => Promise<void>;
  /** Save to Library: what writing the open revision into the entry's transcript changes, for the person to say yes to. */
  askSave: () => Promise<void>;
  /** The save also marks the new transcript clean. */
  setCloudMarkClean: (markClean: boolean) => Promise<void>;
  /** The person said yes: the change is made. */
  confirmCloud: () => Promise<void>;
  closeCloud: () => void;
  openPath: (path: string, song?: string | null) => Promise<void>;
  pickRoot: () => Promise<void>;
  openSong: (entry: SongEntry) => Promise<void>;
  reloadSong: () => Promise<void>;
  stepSong: (d: number) => void;
  setFilter: (f: string) => void;
  togglePlay: () => void;
  playRange: (start: number, end: number, loop?: boolean) => void;
  setRange: (range: { start: number; end: number } | null) => void;
  /** I and O: the selected stretch starts or ends at the playhead (with none, a 2 s one starts or ends there). */
  setRangeEdge: (edge: 'start' | 'end') => void;
  /** Play the selected stretch, once or looping. */
  playSelection: (loop?: boolean) => void;
  /** Mark the selected stretch: words are sung there that the transcript lacks. */
  addMissingRange: () => void;
  updateMissingRange: (id: string, patch: Partial<Pick<MissingRange, 'note' | 'words'>>) => void;
  removeMissingRange: (id: string) => void;
  replayLine: () => void;
  seek: (t: number) => void;
  nudge: (d: number) => void;
  setRate: (r: number) => void;
  setLead: (l: number) => void;
  setSpan: (s: number) => void;
  zoom: (d: number) => void;
  setViewStart: (s: number | null) => void;
  selectWord: (i: number | null, seek?: boolean) => void;
  /** Put the caret there; the word it means (the one after it, else the line's last) is selected, unless `select` names another. */
  setCaret: (caret: Caret | null, select?: number) => void;
  stepWord: (d: number) => void;
  setTimes: (changes: TimeChange[]) => void;
  setEdgeAtPlayhead: (edge: 'start' | 'end', i?: number) => void;
  trimWord: (i: number, side: 'start' | 'end') => void;
  resetWord: (i: number) => void;
  resetAll: () => void;
  toggleDelete: (i: number) => void;
  startRewrite: (i: number, where: EditWhere) => void;
  endRewrite: () => void;
  rewriteWord: (i: number, text: string) => void;
  pushLine: (i: number, d: 1 | -1) => void;
  /** Split the line before word i (Enter at the caret): i and the words after it become a new line below. */
  splitLineAt: (i: number) => void;
  /** Join line k (an index in `lines`) to the line above (Backspace at its start). */
  joinLineUp: (k: number) => void;
  undo: () => void;
  redo: () => void;
  undoRewrite: (i: number) => void;
  undoLineMoves: (is: number[]) => void;
  restoreWord: (i: number) => void;
  toggleClean: () => Promise<void>;
  addMark: (kind: MarkKind) => void;
  /** A mark on a whole line, with no word: the line with that key, else the selected word's, else the one on screen. */
  markLine: (kind: MarkKind, key?: string) => void;
  updateMark: (id: string, note: string) => void;
  setMarkKind: (id: string, kind: MarkKind) => void;
  removeMark: (id: string) => void;
  setFocusMark: (id: string | null) => void;
  setStatus: (status: TranscriptRevision['status']) => void;
  copyInstructions: () => Promise<void>;
  /** Saves the open revision now. `reload: false` when the song is about to be opened again or left anyway. */
  flushSave: (opts?: { reload?: boolean }) => Promise<void>;
  setShortcutsOpen: (open: boolean) => void;
}

let audio: HTMLAudioElement | null = null;
let raf = 0;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** playRange stops the song here. */
let stopAt: number | null = null;
/** …or goes back here and plays on, when it loops. */
let loopFrom: number | null = null;
/** Revisions already written to disk (song id + rev id): one taken back to no changes is written again, empty. */
const written = new Set<string>();
/**
 * What each revision says (song id + rev id → revisionContent) as it was opened or last written: the open revision is
 * written only when it says something else.
 */
const savedAs = new Map<string, string>();

const now = () => new Date().toISOString();

/** The highest rev-NNN.json in a song's revisions folder (0 for none). */
async function lastRevisionNumber(dir: FileSystemDirectoryHandle): Promise<number> {
  return Math.max(0, ...(await listFileNames(dir)).map(revisionNumber));
}

/** A revision read from disk, with the lists older ones lack. */
const withDefaults = (r: TranscriptRevision): TranscriptRevision => ({
  ...r,
  marks: r.marks ?? [],
  timings: r.timings ?? [],
  deleted: r.deleted ?? [],
  rewrites: r.rewrites ?? [],
  lineMoves: r.lineMoves ?? [],
  lineEdits: r.lineEdits ?? [],
  missingRanges: r.missingRanges ?? [],
});
const uid = () => Math.random().toString(36).slice(2, 9);
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The page's address says what is open: a folder by its path, or a Library collection (`<space>/<collection>`), and the song. */
function urlState(at: { path?: string; library?: string; song?: string } = {}) {
  const u = new URL(window.location.href);
  for (const key of ['path', 'library', 'song'] as const) {
    const value = at[key];
    if (value) u.searchParams.set(key, value);
    else u.searchParams.delete(key);
  }
  window.history.replaceState(null, '', u.toString());
}

const libraryParam = (c: Pick<LibraryCollection, 'space' | 'collection'>) => `${c.space}/${c.collection}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Which collection a folder's songs are compared with (by the folder's path or name): `<space>/<collection>`, or 'off'. */
const SYNC_KEY = (root: Pick<Root, 'path' | 'name'>) => `transcript-cleaner:sync:${root.path ?? root.name}`;
function rememberedSync(root: Pick<Root, 'path' | 'name'>): string | null {
  try {
    return localStorage.getItem(SYNC_KEY(root));
  } catch {
    return null;
  }
}
function rememberSync(root: Pick<Root, 'path' | 'name'>, value: string) {
  try {
    localStorage.setItem(SYNC_KEY(root), value);
  } catch {
    /* the choice is only not kept */
  }
}

/** The Library's links to what plays of a song, by song: played from there when the browser can't keep a copy. */
const streamLinks = new Map<string, string>();

/** Where the timeline starts for a playhead at `t`. */
export const followStart = (t: number, span: number) => Math.max(0, t - span * FOLLOW_AT);

export const useTranscriptStore = create<State>((set, get) => {
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    set({ saveState: 'idle' });
    saveTimer = setTimeout(() => void get().flushSave(), 700);
  };

  /** The revision with the words moved so far, ready to save. */
  const withTimings = (rev: TranscriptRevision): TranscriptRevision => {
    const { song, words, lead } = get();
    if (!song) return rev;
    const timings = words
      .filter(w => {
        const o = song.original[w.i];
        return o && (Math.abs(o.start - w.start) > 0.0005 || Math.abs(o.end - w.end) > 0.0005);
      })
      .map(w => ({ i: w.i, text: w.text, from: song.original[w.i], to: { start: round3(w.start), end: round3(w.end) } }));
    return { ...rev, timings, lead, updatedAt: now() };
  };

  /** The open revision, or a new one (rev-NNN after the last) the first time something is marked or moved. */
  const ensureRevision = (): TranscriptRevision | null => {
    const { revision, song, root } = get();
    if (revision) return revision;
    if (!song) return null;
    return {
      schema: 'mediamake.transcript-revision/v1',
      id: revisionIdOf(song.nextRev),
      song: song.entry.title,
      folder: song.entry.folder,
      transcript: song.entry.transcript,
      audio: song.entry.audio,
      ...(root?.library && song.entry.library
        ? { library: { space: root.library.space, spaceName: root.library.spaceName, collection: root.library.collection, entry: song.entry.library.slug } }
        : root?.path
          ? { path: song.entry.folder ? `${root.path}/${song.entry.folder}` : root.path }
          : {}),
      status: 'open',
      lead: get().lead,
      basedOn: song.stamp,
      createdAt: now(),
      updatedAt: now(),
      marks: [],
      timings: [],
      deleted: [],
      rewrites: [],
      lineMoves: [],
      missingRanges: [],
    };
  };

  /**
   * The open revision was made on a transcript that has changed since (Claude applied it, or edited the file): its edits
   * are found again on the transcript as it is now, by each word's text and time. When Claude applied it (`applied`, status
   * done), its file is left as Claude marked it and what is new since goes in the next revision; otherwise it is written
   * again under its number. Then the song opens again on the new transcript, unless it is being left (`reload` false).
   */
  const saveOnto = async (dir: FileSystemDirectoryHandle, revision: TranscriptRevision, applied: TranscriptRevision | null, reload: boolean) => {
    const song = get().song;
    if (!song) return;
    set({ revision: null });
    const read = await readJsonIn<TranscriptFile>(song.dir, song.entry.transcript);
    if (!read) throw new Error(`${song.entry.transcript} not found`);
    const base = wordsOf(read.data);
    const { revision: rebased, dropped } = rebaseRevision(withTimings(revision), base, { before: song.base, applied });
    let next: TranscriptRevision = { ...rebased, basedOn: stampOf(base) };
    if (applied) next = { ...next, id: revisionIdOf((await lastRevisionNumber(dir)) + 1), status: 'open', createdAt: now(), updatedAt: now() };
    const keep = !!changeCount(next) || (!applied && written.has(`${song.entry.id}/${revision.id}`));
    if (keep) {
      await writeFileIn(dir, revisionFileName(next.id), JSON.stringify(next, null, 2) + '\n');
      await writeFileIn(dir, `${next.id}.md`, revisionToMarkdown(next));
      written.add(`${song.entry.id}/${next.id}`);
      savedAs.set(`${song.entry.id}/${next.id}`, revisionContent(next));
    }
    const what = applied
      ? `${revision.id} was applied to ${song.entry.transcript}, so it is left as it is${keep ? `: the changes made since are in ${next.id}` : ''}.`
      : `${song.entry.transcript} changed while it was open: ${next.id} now follows it.`;
    if (dropped.length) toast.warning(`${what} ${droppedText(revision.id, dropped)}`, { duration: 20000 });
    else toast.message(what);
    set({ saveState: keep ? 'saved' : 'idle' });
    if (reload && get().song === song) {
      const t = get().time;
      await get().openSong(song.entry);
      get().seek(t);
    }
  };

  const snapshotOf = (rev: TranscriptRevision | null, label: string): Snapshot => ({
    label,
    deleted: rev?.deleted ?? [],
    rewrites: rev?.rewrites ?? [],
    lineMoves: rev?.lineMoves ?? [],
    lineEdits: rev?.lineEdits ?? [],
    caret: get().caret,
  });

  /**
   * A revision with new word edits: the words on screen follow it, and it saves. Each one can be undone (⌘Z): `label`
   * names it, and `history: false` is for undo and redo themselves.
   */
  const commit = (rev: TranscriptRevision, label = 'the edit', history = true) => {
    const { song } = get();
    if (!song) return;
    if (history) set(s => ({ undoStack: [...s.undoStack, snapshotOf(s.revision, label)].slice(-UNDO_LIMIT), redoStack: [] }));
    const words = revisedWords(song.base, get().words, rev);
    const lines = linesOf(words, song.doc);
    // every move names the line it ends up on, as it reads now
    const lineMoves = withLineTexts(rev.lineMoves ?? [], lines);
    set({ words, lines });
    set({ revision: withTimings({ ...rev, lineMoves, status: rev.status === 'done' ? 'open' : rev.status }) });
    scheduleSave();
  };

  /** A split or a join: its words' new places go in the revision's line moves, and the edit in its line edits. */
  const reline = (r: Relining, label: string) => {
    const { song } = get();
    const base = ensureRevision();
    if (!song || !base) return;
    const lineMoves = relinedMoves(song.base, base.lineMoves ?? [], r);
    // back to the transcript's lines (a split joined again): nothing to tell Claude
    const lineEdits = lineMoves.some(m => m.by) ? [...(base.lineEdits ?? []), r.edit] : [];
    commit({ ...base, lineMoves, lineEdits }, label);
  };

  const RELINE_HINTS: Record<Exclude<ReliningResult, Relining>['error'], string> = {
    'line-start': 'The caret is at the start of the line: put it before the word the new line should start with',
    'first-line': 'This is the first line: there is no line above to join it to',
    unnumbered: 'This transcript has no stanza and line numbers to split or join lines by',
    'no-word': 'Put the caret in a line first',
  };

  /** Undo and redo: the word edits as they were, and the caret where it was. */
  const restore = (to: Snapshot) => {
    const rev = get().revision;
    if (!rev) return;
    commit({ ...rev, deleted: to.deleted, rewrites: to.rewrites, lineMoves: to.lineMoves, lineEdits: to.lineEdits }, to.label, false);
    if (to.caret) set({ caret: to.caret, selected: to.caret.i });
  };

  const tick = () => {
    if (!audio) return;
    const t = audio.currentTime;
    if (stopAt !== null && t >= stopAt) {
      if (loopFrom !== null) {
        audio.currentTime = loopFrom;
        set({ time: loopFrom });
        raf = requestAnimationFrame(tick);
        return;
      }
      stopAt = null;
      audio.pause();
      return;
    }
    set({ time: t });
    raf = requestAnimationFrame(tick);
  };

  const loadRoot = async (root: Root, song?: string | null) => {
    set({ root, songs: [], scanning: { done: 0, total: 0 }, error: null, sync: null });
    try {
      const songs = await scanSongs(root.handle, (done, total) => set({ scanning: { done, total } }));
      set({ songs, scanning: null });
      if (!songs.length) set({ error: 'No transcripts here: a song folder holds <audio>.transcript.json beside its audio.' });
      const wanted = song ? songs.find(s => s.folder === song || s.title === song || s.id === song) : null;
      void startSync(root);
      if (wanted) await get().openSong(wanted);
    } catch (err) {
      set({ scanning: null, error: err instanceof Error ? err.message : String(err) });
    }
  };

  /* ---------- the Cloud Library ---------- */

  let mePromise: Promise<Me | null> | null = null;
  const meReady = () =>
    (mePromise ??= whoAmI().then(me => {
      set({ me });
      return me;
    }));

  const cantWrite = (place: LibraryPlace) =>
    `You can read ${place.name} but not change it: ${place.sharedBy ? `${place.sharedBy} shares it with your space to read` : `the owner of the ${place.spaceName} space can make you an editor`}`;

  /**
   * A Library song's copy in this browser (its transcript, written lyrics, captions and master), brought in line with its entry:
   * a transcript someone saved since replaces the one here (the open revision then follows it, as it does a folder's).
   * What plays (the song's preview, else its master) is downloaded once, and again only when the entry's changes; when the browser can't keep it, it plays
   * from the Library's link, without a waveform.
   */
  const fetchLibrarySong = async (root: Root & { library: LibraryPlace }, entry: SongEntry) => {
    const place = root.library;
    const dir = await getSubdir(root.handle, entry.folder, true);
    if (!dir) throw new Error(`Could not make a place for ${songName(entry)} in this browser`);
    const meta = await readJsonIn<{ sha256: string; name: string }>(dir, AUDIO_META).catch(() => null);
    const master = playedOf(entry.library);
    const cached = master && meta?.data.sha256 === master.sha256 ? await readFileIn(dir, meta.data.name) : null;
    set({ loading: `Reading ${songName(entry)} from the Library…` });
    const got = await readSong(place.space, place.collection, entry.folder, !!master && !cached);
    if (!got.song.transcript) throw new Error(`${got.song.title} has no transcript in the Library`);
    const fresh = songOfEntry(place, { ...got.song, transcript: got.song.transcript });
    const here = await readFileIn(dir, fresh.transcript);
    if (!here || (await sha256Hex(here)) !== got.song.transcript.sha256) await writeFileIn(dir, fresh.transcript, got.transcript);
    if (got.lyrics) await writeFileIn(dir, trackLyricsFile(fresh.title), got.lyrics);
    if (got.captions) await writeFileIn(dir, captionsFile(fresh.title), got.captions);
    let stream = streamLinks.get(fresh.id) ?? null;
    const latest = playedOf(got.song);
    if (latest && got.audio) {
      stream = got.audio;
      streamLinks.set(fresh.id, got.audio);
      set({ loading: `Downloading ${got.song.preview ? 'the preview' : 'the master'} of ${songName(fresh)} (${Math.max(1, Math.round(latest.size / 1e6))} MB)…` });
      try {
        const res = await fetch(got.audio);
        if (!res.ok) throw new Error(`the download failed (${res.status})`);
        await writeFileIn(dir, fresh.audio!, await res.blob());
        await writeFileIn(dir, AUDIO_META, JSON.stringify({ sha256: latest.sha256, name: fresh.audio }, null, 2) + '\n');
        // the copy kept before (the master, once the song has a preview) is not kept beside the new one
        if (meta && meta.data.name !== fresh.audio) await removeFileIn(dir, meta.data.name).catch(() => {});
      } catch {
        /* it plays from the link */
      }
    }
    return { dir, entry: fresh, stream };
  };

  /**
   * Save to Library, planned: the open revision written into the transcript as the browser holds it (the entry's), what
   * that changes in words, and the Library's own sentence from a dry run. Nothing is uploaded or saved here.
   */
  const planSave = async (markClean: boolean): Promise<CloudAsk> => {
    const { song, root } = get();
    const rev = get().revision;
    const lib = song?.entry.library;
    const place = root?.library;
    if (!song || !lib || !place || !rev) throw new Error('Open a song from the Library first');
    const file = await readFileIn(song.dir, song.entry.transcript);
    if (!file) throw new Error(`${song.entry.transcript} is gone from this browser: open the song again`);
    const original = await file.text();
    const planned = withTimings(rev);
    const applied = applyRevision(JSON.parse(original), planned);
    const text = transcriptText(applied.doc, original);
    const sha256 = await sha256Hex(text);
    const words = wordsOf(applied.doc).length;
    const mark: CloudCleanMark = { schema: 'mediamake.transcript-clean/v1', sha256, words, markedAt: now() };
    const body: SaveBody = {
      space: place.space,
      collection: place.collection,
      slug: lib.slug,
      rev: lib.rev,
      transcript: { sha256, name: song.entry.transcript, size: new Blob([text]).size, ...(lib.transcript.madeFrom && { madeFrom: lib.transcript.madeFrom }) },
      ...(markClean && { fields: { [CLEAN_KEY]: mark } }),
    };
    const dry = await dryRun(body);
    const c = applied.counts;
    const summary = [
      c.timings ? `${plural(c.timings, 'word time')} set as you moved ${c.timings === 1 ? 'it' : 'them'}` : '',
      c.rewrites ? `${plural(c.rewrites, 'word')} rewritten` : '',
      c.lineMoves ? `${plural(c.lineMoves, 'word')} moved to another line${c.checks ? ` (${plural(c.checks, 'check entry', 'check entries')} moved along)` : ''}` : '',
      c.deleted ? `${plural(c.deleted, 'word')} deleted` : '',
      `${song.entry.transcript} in the entry is replaced: ${plural(song.base.length, 'word')} now, ${words} after`,
      markClean
        ? `The new transcript is marked clean, for everyone on the ${place.spaceName} space`
        : lib.clean
          ? 'The clean mark was for the transcript it replaces: the new one is not clean until someone marks it'
          : '',
    ].filter(Boolean);
    const { marks, missingRanges } = applied.left;
    const leftParts = [marks.length ? plural(marks.length, 'mark') : '', missingRanges.length ? `${plural(missingRanges.length, 'stretch', 'stretches')} where words are missing` : ''].filter(Boolean);
    const notes = [
      leftParts.length ? `${leftParts.join(' and ')} can't be written by the screen: ${marks.length + missingRanges.length === 1 ? 'it stays' : 'they stay'} open in the next revision, for you or Claude` : '',
      applied.skipped.length ? `Left out, as their words no longer read so: ${applied.skipped.join(', ')}` : '',
    ].filter(Boolean);
    return { kind: 'save', markClean, busy: null, ask: dry.ask, summary, notes, warnings: dry.warnings, body, text, planned: revisionContent(planned) };
  };

  /**
   * The Library refused a change because the entry moved on since the song was opened (409). When its transcript is
   * still the one here (someone marked it clean, or changed a field), the song takes the entry's revision and clean
   * mark, and the caller asks again. False when the transcript itself changed: the song has to be opened again.
   */
  const catchUp = async (err: unknown): Promise<boolean> => {
    if (!(err instanceof LibraryError) || err.status !== 409) return false;
    const { song, root } = get();
    const lib = song?.entry.library;
    const place = root?.library;
    if (!song || !lib || !place) return false;
    const listed = await listSongs(place.space, place.collection).catch(() => null);
    const entry = listed?.songs.find(x => x.slug === lib.slug);
    const next = entry ? caughtUp(song.entry, entry) : null;
    if (!next) return false;
    set(s => ({ song: s.song?.entry.id === next.id ? { ...s.song, entry: next } : s.song, songs: s.songs.map(x => (x.id === next.id ? next : x)) }));
    return get().song?.entry === next;
  };

  /** The save planned on the entry as it is now: once more when only something other than its transcript changed since the song was opened. */
  const planSaveOnLatest = async (markClean: boolean): Promise<CloudAsk> => {
    try {
      return await planSave(markClean);
    } catch (err) {
      if (!(await catchUp(err))) throw err;
      return planSave(markClean);
    }
  };

  /**
   * After the save: the revision is in the transcript now (done, with the transcript it made), the copy here is the new
   * transcript, and what a save can't write (marks, missing stretches) carries on in the next revision, found again on
   * it. Then the song opens again from the Library.
   */
  const afterSave = async (ask: CloudAsk, savedRev: number) => {
    const { song } = get();
    const rev = get().revision;
    const lib = song?.entry.library;
    const t = ask.body?.transcript;
    if (!song || !lib || !rev || !ask.text || !t) return;
    // nothing saves the revision from here on but this
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const at = now();
    const dir = await getSubdir(song.dir, revisionsDirOf(song.entry), true);
    if (!dir) throw new Error('Could not keep the revision in this browser');
    let done: TranscriptRevision = { ...withTimings(rev), status: 'done', savedTo: { sha256: t.sha256, at }, updatedAt: at };
    if (!written.has(`${song.entry.id}/${done.id}`)) {
      const free = (await lastRevisionNumber(dir)) + 1;
      if (revisionNumber(revisionFileName(done.id)) < free) done = { ...done, id: revisionIdOf(free) };
    }
    await writeFileIn(dir, revisionFileName(done.id), JSON.stringify(done, null, 2) + '\n');
    await writeFileIn(dir, `${done.id}.md`, revisionToMarkdown(done));
    written.add(`${song.entry.id}/${done.id}`);
    savedAs.set(`${song.entry.id}/${done.id}`, revisionContent(done));
    await writeFileIn(song.dir, song.entry.transcript, ask.text);
    let carried: string | null = null;
    if (rev.marks.length || rev.missingRanges?.length) {
      const base = wordsOf(JSON.parse(ask.text) as TranscriptFile);
      const carry: TranscriptRevision = {
        ...done,
        id: revisionIdOf((await lastRevisionNumber(dir)) + 1),
        status: 'open',
        savedTo: undefined,
        createdAt: at,
        updatedAt: at,
        timings: [],
        deleted: [],
        rewrites: [],
        lineMoves: [],
        lineEdits: [],
        marks: rev.marks,
        missingRanges: rev.missingRanges ?? [],
      };
      const next = { ...rebaseRevision(carry, base, { before: song.base }).revision, basedOn: stampOf(base) };
      await writeFileIn(dir, revisionFileName(next.id), JSON.stringify(next, null, 2) + '\n');
      await writeFileIn(dir, `${next.id}.md`, revisionToMarkdown(next));
      written.add(`${song.entry.id}/${next.id}`);
      savedAs.set(`${song.entry.id}/${next.id}`, revisionContent(next));
      carried = next.id;
    }
    const mark = ask.markClean ? cleanMarkOf(ask.body?.fields?.[CLEAN_KEY]) : null;
    const { clean: _was, ...rest } = lib;
    const library: LibraryRef = {
      ...rest,
      rev: savedRev,
      transcript: { name: t.name, sha256: t.sha256, size: t.size, addedAt: at, ...(t.madeFrom && { madeFrom: t.madeFrom }) },
      ...(mark ? { clean: mark } : _was ? { clean: _was } : {}),
    };
    const entry: SongEntry = { ...song.entry, library, clean: !!mark };
    // the revision is written: opening the song again starts from the transcript as saved
    set(s => ({ revision: null, songs: s.songs.map(x => (x.id === entry.id ? entry : x)) }));
    const time = get().time;
    await get().openSong(entry);
    get().seek(time);
    return { done: done.id, carried };
  };

  /**
   * The clean mark on the entry, asked first: for the transcript as the Library has it (its SHA-256). `want` is the
   * mark's state to ask for (the other one than the song has, when not given); `again` is the second ask, on an entry
   * that moved on since the song was opened.
   */
  const askClean = async (want?: boolean, again = false): Promise<void> => {
    const { song, root, revision } = get();
    const lib = song?.entry.library;
    const place = root?.library;
    if (!song || !lib || !place) return;
    if (!place.mayWrite) {
      toast.error(cantWrite(place));
      return;
    }
    const clean = want ?? !song.entry.clean;
    if (again && !!song.entry.clean === clean) {
      // someone did it meanwhile
      set({ cloud: null });
      toast.message(clean ? `${songName(song.entry)} is already marked clean in ${place.name}` : `${songName(song.entry)} has no clean mark in ${place.name} any more`, { duration: 8000 });
      return;
    }
    const ask: CloudAsk = { kind: clean ? 'clean' : 'unclean', markClean: clean, busy: 'Checking what changes…' };
    set({ cloud: ask });
    try {
      const mark: CloudCleanMark = { schema: 'mediamake.transcript-clean/v1', sha256: lib.transcript.sha256, words: song.base.length, markedAt: now() };
      const body: SaveBody = { space: place.space, collection: place.collection, slug: lib.slug, rev: lib.rev, fields: { [CLEAN_KEY]: clean ? mark : null } };
      const dry = await dryRun(body);
      const pending = writableCount(revision);
      set({
        cloud: {
          ...ask,
          busy: null,
          ask: dry.ask,
          warnings: dry.warnings,
          body,
          summary: [
            clean
              ? `Marks ${song.entry.transcript} in the Library clean (${plural(song.base.length, 'word')}), for everyone on the ${place.spaceName} space`
              : `Takes the clean mark off ${song.entry.transcript} in the Library`,
          ],
          notes:
            clean && pending && revision
              ? [`${revision.id} has ${plural(pending, 'change')} not saved to the Library: this marks the transcript as the Library has it now. Save to Library with “Mark it clean” marks the new one instead.`]
              : [],
        },
      });
    } catch (err) {
      if (!again && (await catchUp(err))) return askClean(clean, true);
      set({ cloud: { ...ask, busy: null, error: errorText(err), stale: err instanceof LibraryError && err.status === 409 } });
    }
  };

  /* ---------- a folder's songs against a Songs collection ---------- */

  /** The entry each of the folder's songs was matched with, for the last comparison. */
  let syncEntries = new Map<string, LibrarySong>();

  const syncOne = async (root: Root, s: SongEntry): Promise<SyncInfo> => {
    const entry = syncEntries.get(s.id);
    if (!entry) return { state: 'not-in-library' };
    const dir = s.folder ? await getSubdir(root.handle, s.folder, false) : root.handle;
    const file = dir ? await readFileIn(dir, s.transcript) : null;
    if (!file) return { state: 'not-in-library' };
    return syncOf({ sha256: await sha256Hex(file), modified: file.lastModified }, entry);
  };

  /** Each of the folder's songs against the collection: matched by file names, then titles; compared by SHA-256. */
  const computeSync = async (c: LibraryCollection, listed?: LibrarySong[]) => {
    const root = get().root;
    if (!root || root.library) return;
    set({ sync: { with: c, bySong: {}, checking: true } });
    try {
      const entries = listed ?? (await listSongs(c.space, c.collection)).songs;
      syncEntries = matchSongs(get().songs, entries);
      const bySong: Record<string, SyncInfo> = {};
      const songs = get().songs;
      for (const [n, s] of songs.entries()) {
        if (get().root !== root) return;
        bySong[s.id] = await syncOne(root, s).catch((): SyncInfo => ({ state: 'not-in-library' }));
        if (n % 12 === 11) set(st => (st.root === root ? { sync: { with: c, bySong: { ...bySong }, checking: true } } : {}));
      }
      set(st => (st.root === root ? { sync: { with: c, bySong, checking: false } } : {}));
    } catch (err) {
      set(st => (st.root === root ? { sync: { with: c, bySong: {}, checking: false, error: errorText(err) } } : {}));
    }
  };

  /** For a Library member: the folder's songs against the collection chosen for it before, else the one most of them are in. */
  const startSync = async (root: Root) => {
    if (root.library || !get().songs.length) return;
    const me = await meReady();
    if (!me?.library || get().root !== root) return;
    const remembered = rememberedSync(root);
    if (remembered === 'off') {
      set({ sync: { with: null, bySong: {}, checking: false } });
      return;
    }
    set({ sync: { with: null, bySong: {}, checking: true } });
    try {
      const collections = await get().loadCollections();
      let pick = remembered ? collections.find(c => libraryParam(c) === remembered) : undefined;
      let listed: LibrarySong[] | undefined;
      if (!pick) {
        let best = 0;
        for (const c of collections.slice(0, 6)) {
          const { songs } = await listSongs(c.space, c.collection).catch(() => ({ songs: [] as LibrarySong[] }));
          const n = matchSongs(get().songs, songs).size;
          if (n > best) [best, pick, listed] = [n, c, songs];
        }
      }
      if (get().root !== root) return;
      if (!pick) set({ sync: { with: null, bySong: {}, checking: false } });
      else await computeSync(pick, listed);
    } catch (err) {
      set(st => (st.root === root ? { sync: { with: null, bySong: {}, checking: false, error: errorText(err) } } : {}));
    }
  };

  /** One song's state again (it was opened, or its transcript changed). */
  const resync = async (s: SongEntry) => {
    const { root, sync } = get();
    if (!root || root.library || !sync?.with || sync.checking) return;
    const info = await syncOne(root, s).catch(() => null);
    if (info) set(st => (st.sync && st.root === root ? { sync: { ...st.sync, bySong: { ...st.sync.bySong, [s.id]: info } } } : {}));
  };

  return {
    support: 'checking',
    canPick: false,
    root: null,
    songs: [],
    scanning: null,
    filter: '',
    song: null,
    loading: null,
    error: null,
    words: [],
    lines: [],
    time: 0,
    playing: false,
    rate: 1,
    lead: 0.3,
    span: 8,
    viewStart: null,
    selected: null,
    range: null,
    looping: false,
    caret: null,
    editing: null,
    undoStack: [],
    redoStack: [],
    revision: null,
    focusMark: null,
    saveState: 'idle',
    shortcutsOpen: false,
    me: undefined,
    collections: null,
    collectionsError: null,
    sync: null,
    cloud: null,

    init: () => {
      const s = getFolderSupport();
      // the Library's songs and a folder opened by its path work on the browser's own storage, with no picker
      const ownStorage = window.isSecureContext && typeof navigator.storage?.getDirectory === 'function' && typeof FileSystemFileHandle !== 'undefined' && 'createWritable' in FileSystemFileHandle.prototype;
      set({ support: s.supported || ownStorage ? 'ok' : s.reason, canPick: s.supported });
      void meReady();
      const params = new URLSearchParams(window.location.search);
      const path = params.get('path');
      const library = params.get('library');
      const open = get().root;
      // the screen mounting again (coming back to it) keeps the folder or collection and the song it has open
      if (library) {
        const [space, collection] = library.split('/');
        if (space && collection && !(open?.library && libraryParam(open.library) === library)) void get().openLibrary({ space, collection }, params.get('song'));
      } else if (path && open?.path !== path) void get().openPath(path, params.get('song'));
    },

    loadCollections: async force => {
      const known = get().collections;
      if (known && !force) return known;
      try {
        const collections = await songCollections();
        set({ collections, collectionsError: null });
        return collections;
      } catch (err) {
        set({ collectionsError: errorText(err) });
        throw err;
      }
    },

    openLibrary: async (c, song) => {
      await get().flushSave({ reload: false });
      set({ error: null, loading: 'Opening the Library…', sync: null, scanning: null });
      try {
        const [{ place, songs }, handle] = await Promise.all([listSongs(c.space, c.collection), browserFolder(c.space, c.collection)]);
        const entries = songs.flatMap(s => (s.transcript ? [songOfEntry(place, { ...s, transcript: s.transcript })] : []));
        set({ root: { handle, name: place.name, library: place }, songs: entries, loading: null });
        urlState({ library: libraryParam(place), song: song ?? undefined });
        if (!entries.length) set({ error: `No song in ${place.name} has a transcript yet.` });
        const wanted = song ? entries.find(s => s.folder === song || s.id === song) : null;
        if (wanted) await get().openSong(wanted);
      } catch (err) {
        set({ loading: null, error: `Could not open the Library: ${errorText(err)}` });
      }
    },

    compareWith: async c => {
      const root = get().root;
      if (!root || root.library) return;
      rememberSync(root, c ? libraryParam(c) : 'off');
      if (c) await computeSync(c);
      else set({ sync: { with: null, bySong: {}, checking: false } });
    },

    refreshSync: async () => {
      const { root, sync } = get();
      if (!root || root.library) return;
      if (sync?.with) await computeSync(sync.with);
      else await startSync(root);
    },

    askSave: async () => {
      const { song, root } = get();
      const place = root?.library;
      if (!song?.entry.library || !place) return;
      if (!place.mayWrite) {
        toast.error(cantWrite(place));
        return;
      }
      await get().flushSave({ reload: false });
      const rev = get().revision;
      if (!writableCount(rev)) {
        toast.message(
          changeCount(rev)
            ? 'Marks and stretches where words are missing need someone to write the words: rewrite the word yourself, or Copy for Claude'
            : 'Nothing to save yet: move, rewrite, delete or re-line words first',
        );
        return;
      }
      set({ cloud: { kind: 'save', markClean: false, busy: 'Checking what the save changes…' } });
      try {
        set({ cloud: await planSaveOnLatest(false) });
      } catch (err) {
        set({ cloud: { kind: 'save', markClean: false, busy: null, error: errorText(err), stale: err instanceof LibraryError && err.status === 409 } });
      }
    },

    setCloudMarkClean: async markClean => {
      const ask = get().cloud;
      if (!ask || ask.kind !== 'save' || ask.busy) return;
      set({ cloud: { ...ask, markClean, busy: 'Checking what the save changes…', error: undefined } });
      try {
        set({ cloud: await planSaveOnLatest(markClean) });
      } catch (err) {
        set({ cloud: { ...ask, markClean, busy: null, error: errorText(err), stale: err instanceof LibraryError && err.status === 409 } });
      }
    },

    confirmCloud: async () => {
      const ask = get().cloud;
      const { song, root } = get();
      const place = root?.library;
      const lib = song?.entry.library;
      if (!ask?.body || ask.busy || ask.error || !song || !place || !lib) return;
      const step = (busy: string) => set(s => (s.cloud ? { cloud: { ...s.cloud, busy } } : {}));
      try {
        if (ask.kind === 'save') {
          const rev = get().revision;
          // an edit made while the question was open: the save is asked again, with it
          if (!rev || ask.planned !== revisionContent(withTimings(rev))) {
            step('The revision changed: checking again…');
            set({ cloud: await planSave(ask.markClean) });
            toast.message('The revision changed while you were asked: check what the save writes now');
            return;
          }
          const t = ask.body.transcript!;
          const sha = await uploadTranscript(place.space, place.collection, new File([ask.text!], t.name, { type: 'application/json' }), step);
          if (sha !== t.sha256) throw new Error('The transcript read differently while it was uploaded: nothing was saved, try again');
          step('Saving the entry…');
          const saved = await saveEntry(ask.body);
          step('Keeping the new transcript in this browser…');
          const after = await afterSave(ask, saved.entry.rev);
          set({ cloud: null });
          toast.success(
            `Saved to ${place.name}: ${songName(song.entry)} has the new transcript${ask.markClean ? ', marked clean' : ''}.${after?.carried ? ` The marks and missing stretches are in ${after.carried}.` : ''}`,
            { duration: 8000 },
          );
          return;
        }
        step(ask.kind === 'clean' ? 'Marking it clean…' : 'Taking the mark off…');
        const saved = await saveEntry(ask.body);
        const mark = ask.kind === 'clean' ? cleanMarkOf(ask.body.fields?.[CLEAN_KEY]) : null;
        const { clean: _was, ...rest } = lib;
        const library: LibraryRef = { ...rest, rev: saved.entry.rev, ...(mark && { clean: mark }) };
        const entry: SongEntry = { ...song.entry, library, clean: !!mark };
        set(s => ({ cloud: null, song: s.song?.entry.id === entry.id ? { ...s.song, entry } : s.song, songs: s.songs.map(x => (x.id === entry.id ? entry : x)) }));
        toast.success(mark ? `${songName(entry)} is marked clean in ${place.name}` : `${songName(entry)} is no longer marked clean in ${place.name}`);
      } catch (err) {
        let failed = err;
        // the entry moved on while the question was open, its transcript did not: asked again, on the entry as it is
        if (await catchUp(err)) {
          try {
            step('The entry changed in the Library: checking again…');
            if (ask.kind === 'save') set({ cloud: await planSave(ask.markClean) });
            else await askClean(ask.kind === 'clean', true);
            if (get().cloud) toast.message(`${songName(song.entry)} changed in the Library while you were asked (not its transcript): check what this writes now`, { duration: 8000 });
            return;
          } catch (second) {
            failed = second;
          }
        }
        set(s => ({ cloud: s.cloud && { ...s.cloud, busy: null, error: errorText(failed), stale: failed instanceof LibraryError && failed.status === 409 } }));
      }
    },

    closeCloud: () => {
      if (!get().cloud?.busy) set({ cloud: null });
    },

    openPath: async (path, song) => {
      set({ error: null, loading: 'Opening the folder…' });
      const opened = await openDevFolder(path);
      set({ loading: null });
      if ('error' in opened) {
        set({
          error:
            opened.error === 'no-dev-server'
              ? 'Opening a folder by its path needs MediaMake running on this computer (npm run dev -w mediamake). Use “Open a folder” instead.'
              : `No folder at ${path}.`,
        });
        return;
      }
      urlState({ path: opened.path, song: song ?? undefined });
      await loadRoot({ handle: opened.handle, name: opened.path.split('/').pop() ?? opened.path, path: opened.path }, song);
    },

    pickRoot: async () => {
      if (!get().canPick) {
        toast.message('Opening a folder needs Chrome, Edge or another Chromium browser: this one has no folder picker.');
        return;
      }
      try {
        const handle = await pickFolder();
        if ((await requestReadWrite(handle)) !== 'granted') {
          toast.error('The folder needs read and write access: revisions are saved beside the transcripts.');
          return;
        }
        urlState();
        await loadRoot({ handle, name: handle.name });
      } catch (err) {
        if (!isAbortError(err)) toast.error(err instanceof Error ? err.message : String(err));
      }
    },

    openSong: async given => {
      const { root } = get();
      if (!root) return;
      let entry = given;
      await get().flushSave({ reload: false });
      stopAt = null;
      loopFrom = null;
      audio?.pause();
      cancelAnimationFrame(raf);
      const old = get().song;
      if (old?.url) URL.revokeObjectURL(old.url);
      audio = null;
      set({
        loading: `Opening ${entry.title}…`,
        error: null,
        song: null,
        words: [],
        lines: [],
        revision: null,
        selected: null,
        range: null,
        looping: false,
        caret: null,
        editing: null,
        undoStack: [],
        redoStack: [],
        time: 0,
        playing: false,
        viewStart: null,
        focusMark: null,
        saveState: 'idle',
      });
      try {
        let dir: FileSystemDirectoryHandle | null;
        let stream: string | null = null;
        if (root.library && entry.library) {
          // a Library song: its copy in this browser follows the entry first
          const got = await fetchLibrarySong({ ...root, library: root.library }, entry);
          ({ dir, stream, entry } = got);
          const fresh = entry;
          set(s => ({ songs: s.songs.map(x => (x.id === fresh.id ? fresh : x)) }));
        } else dir = entry.folder ? await getSubdir(root.handle, entry.folder, false) : root.handle;
        if (!dir) throw new Error(`Folder ${entry.folder} not found`);
        const read = await readJsonIn<TranscriptFile>(dir, entry.transcript);
        if (!read) throw new Error(`${entry.transcript} not found`);
        const doc = read.data;
        const base = wordsOf(doc);
        const stamp = stampOf(base);
        const original: OpenSong['original'] = {};
        for (const w of base) original[w.i] = { start: w.start, end: w.end };
        // the latest revision that Claude hasn't applied yet carries on; otherwise the next one starts when something is marked
        let revision: TranscriptRevision | null = null;
        let nextRev = 1;
        const revDir = await getSubdir(dir, revisionsDirOf(entry), false);
        if (revDir) {
          // the next number is after every rev-NNN.json there, whatever its status
          nextRev = (await lastRevisionNumber(revDir)) + 1;
          const last = nextRev > 1 ? revisionFileName(revisionIdOf(nextRev - 1)) : null;
          const r = last ? await readJsonIn<TranscriptRevision>(revDir, last) : null;
          if (r && r.data.status !== 'done') {
            revision = withDefaults(r.data);
            written.add(`${entry.id}/${revision.id}`);
            if (!sameStamp(revision.basedOn, stamp)) {
              // the transcript changed since these edits were made (or the revision predates stamps): each edit's word is
              // found again by its text and time, and the ones whose word is gone are left out
              const { revision: rebased, dropped } = rebaseRevision(revision, base);
              if (dropped.length) toast.warning(droppedText(revision.id, dropped), { duration: 20000 });
              else if (revision.basedOn) toast.message(`${entry.transcript} changed since ${revision.id} was made: its edits still match their words.`);
              else if (read.lastModified > Date.parse(revision.createdAt))
                toast.message(`${entry.transcript} changed after ${revision.id} was started: check its edits are on the right words.`);
              revision = { ...rebased, basedOn: stamp };
            }
          }
        }
        // words moved, rewritten, deleted or re-lined in the open revision show as it has them
        const times = base.slice();
        if (revision) for (const t of revision.timings) if (times[t.i]) times[t.i] = { ...times[t.i], start: t.to.start, end: t.to.end };
        const words = revisedWords(base, times, revision);
        const file = entry.audio ? await readFileIn(dir, entry.audio) : null;
        const url = file ? URL.createObjectURL(file) : stream;
        if (url) {
          const a = new Audio(url);
          a.preload = 'auto';
          a.playbackRate = get().rate;
          a.addEventListener('play', () => {
            set({ playing: true, viewStart: null });
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(tick);
          });
          a.addEventListener('pause', () => {
            cancelAnimationFrame(raf);
            set({ playing: false, time: a.currentTime });
          });
          a.addEventListener('ended', () => {
            loopFrom = null;
            set({ playing: false, looping: false });
          });
          a.addEventListener('loadedmetadata', () => set(s => (s.song && audio === a ? { song: { ...s.song, duration: a.duration } } : {})));
          audio = a;
        }
        set({
          song: { entry, dir, doc, base, original, url, duration: 0, peaks: null, nextRev, stamp, modified: read.lastModified },
          words,
          lines: linesOf(words, doc),
          revision,
          lead: revision?.lead ?? get().lead,
          loading: null,
        });
        // the revision as it opened (rebased onto a changed transcript, too) is written only once something in it changes:
        // a rebase alone leaves its file as it is, edits whose words are gone included
        if (revision) savedAs.set(`${entry.id}/${revision.id}`, revisionContent(withTimings(revision)));
        if (root.library) urlState({ library: libraryParam(root.library), song: entry.folder });
        else urlState({ path: root.path, song: entry.folder || entry.title });
        if (root.library && !url) toast.message(`${songName(entry)} has no master in the Library${entry.library?.master ? ' that this browser could open' : ''}: the words show, nothing plays.`);
        else if (!entry.audio) toast.message(`No audio beside ${entry.transcript}: the words show, nothing plays.`);
        else if (!file && url) toast.message('The song plays from the Library: this browser could not keep a copy, so there is no waveform.');
        void resync(entry);
        // the waveform, decoded in the background
        if (file) {
          void (async () => {
            try {
              const ctx = new AudioContext();
              const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
              void ctx.close();
              const peaks = waveformPeaks(buffer, Math.max(1, Math.round(buffer.duration * PEAKS_PER_SECOND)));
              set(s => (s.song?.entry.id === entry.id ? { song: { ...s.song, peaks, duration: s.song.duration || buffer.duration } } : {}));
            } catch {
              /* no waveform: the words still work */
            }
          })();
        }
      } catch (err) {
        set({ loading: null, error: err instanceof Error ? err.message : String(err) });
      }
    },

    reloadSong: async () => {
      const { song, time } = get();
      if (!song) return;
      await get().openSong(song.entry);
      get().seek(time);
    },

    stepSong: d => {
      const { songs, song, filter } = get();
      const f = filter.trim().toLowerCase();
      const list = f ? songs.filter(s => songName(s).toLowerCase().includes(f) || s.title.toLowerCase().includes(f) || s.folder.toLowerCase().includes(f)) : songs;
      if (!list.length) return;
      const at = song ? list.findIndex(s => s.id === song.entry.id) : -1;
      const next = list[Math.max(0, Math.min(list.length - 1, at + d))];
      if (next && next.id !== song?.entry.id) void get().openSong(next);
    },

    setFilter: filter => set({ filter }),

    togglePlay: () => {
      if (!audio) return;
      stopAt = null;
      loopFrom = null;
      set({ looping: false });
      if (audio.paused) void audio.play();
      else audio.pause();
    },

    playRange: (start, end, loop = false) => {
      if (!audio) return;
      audio.currentTime = Math.max(0, start);
      set({ time: audio.currentTime, looping: loop });
      stopAt = end;
      loopFrom = loop ? Math.max(0, start) : null;
      void audio.play();
    },

    setRange: range => {
      if (!range || range.end - range.start < MIN_RANGE) {
        if (get().looping) {
          loopFrom = null;
          stopAt = null;
          set({ looping: false });
        }
        set({ range: null });
        return;
      }
      const d = get().song?.duration || Infinity;
      const start = round3(Math.max(0, Math.min(range.start, range.end)));
      const end = round3(Math.min(d, Math.max(range.start, range.end)));
      set({ range: { start, end } });
      // a looping stretch follows its new edges
      if (get().looping) {
        loopFrom = start;
        stopAt = end;
      }
    },

    setRangeEdge: edge => {
      const { range, time } = get();
      if (edge === 'start') get().setRange(range && range.end - time >= MIN_RANGE ? { start: time, end: range.end } : { start: time, end: time + 2 });
      else get().setRange(range && time - range.start >= MIN_RANGE ? { start: range.start, end: time } : { start: Math.max(0, time - 2), end: time });
    },

    playSelection: (loop = false) => {
      const { range, looping } = get();
      if (!range) {
        toast.message('Select a stretch first: drag on the waveform (or ⇧-drag anywhere), or press I and O at the playhead');
        return;
      }
      // L again stops the loop
      if (loop && looping) {
        audio?.pause();
        loopFrom = null;
        stopAt = null;
        set({ looping: false });
        return;
      }
      get().playRange(range.start, range.end, loop);
    },

    addMissingRange: () => {
      const { range, words, lines } = get();
      if (!range) {
        toast.message('Select a stretch first: drag on the waveform (or ⇧-drag anywhere), or press I and O at the playhead');
        return;
      }
      const base = ensureRevision();
      if (!base) return;
      if (audio && !audio.paused) audio.pause();
      loopFrom = null;
      stopAt = null;
      const r: MissingRange = { id: uid(), start: range.start, end: range.end, note: '', ...rangeContext(words, lines, range.start, range.end), createdAt: now() };
      set({
        revision: withTimings({ ...base, status: 'open', missingRanges: [...(base.missingRanges ?? []), r] }),
        focusMark: r.id,
        range: null,
        looping: false,
      });
      scheduleSave();
    },

    updateMissingRange: (id, patch) => {
      const r = get().revision;
      if (!r) return;
      set({ revision: { ...r, missingRanges: (r.missingRanges ?? []).map(m => (m.id === id ? { ...m, ...patch } : m)), updatedAt: now() } });
      scheduleSave();
    },

    removeMissingRange: id => {
      const r = get().revision;
      if (!r) return;
      set({ revision: { ...r, missingRanges: (r.missingRanges ?? []).filter(m => m.id !== id), updatedAt: now() } });
      scheduleSave();
    },

    replayLine: () => {
      const { words, lines, time, lead } = get();
      const l = lines[momentAt(words, lines, time + lead).line];
      if (!l || !audio) return;
      stopAt = null;
      loopFrom = null;
      set({ looping: false });
      audio.currentTime = Math.max(0, l.start - 0.4);
      set({ time: audio.currentTime });
      void audio.play();
    },

    seek: t => {
      const { song, span, viewStart, playing } = get();
      const d = song?.duration || audio?.duration || 0;
      const to = Math.max(0, d ? Math.min(d, t) : t);
      if (audio) audio.currentTime = to;
      // a paused, panned timeline keeps its place unless the playhead leaves it
      const keep = !playing && viewStart !== null && to >= viewStart && to <= viewStart + span;
      set({ time: to, viewStart: keep ? viewStart : null });
    },

    nudge: d => get().seek(get().time + d),

    setRate: rate => {
      if (audio) audio.playbackRate = rate;
      set({ rate });
    },

    setLead: lead => {
      set({ lead: round3(Math.max(0, Math.min(1, lead))) });
      const r = get().revision;
      if (r) {
        set({ revision: { ...r, lead: get().lead } });
        scheduleSave();
      }
    },

    setSpan: span => set({ span }),

    zoom: d => {
      const at = SPANS.indexOf(get().span);
      const i = Math.max(0, Math.min(SPANS.length - 1, (at < 0 ? 2 : at) + d));
      set({ span: SPANS[i] });
    },

    setViewStart: viewStart => set({ viewStart: viewStart === null ? null : Math.max(0, viewStart) }),

    selectWord: (i, seek) => {
      // the caret goes before the word, so the song's lines carry on from it
      set(s => ({ selected: i, caret: i === null ? s.caret : { i, end: false } }));
      if (seek && i !== null) {
        const w = get().words[i];
        if (w) get().seek(w.start);
      }
    },

    setCaret: (caret, select) => set({ caret, selected: caret ? (select ?? caret.i) : null }),

    stepWord: d => {
      const { words, lines, selected, time, lead } = get();
      if (!words.length) return;
      const cur = selected ?? wordNear(words, lines, time + lead)?.i ?? 0;
      const next = Math.max(0, Math.min(words.length - 1, cur + d));
      get().selectWord(next, true);
    },

    setTimes: changes => {
      const { song } = get();
      if (!song || !changes.length) return;
      const words = get().words.slice();
      for (const c of changes) if (words[c.i]) words[c.i] = { ...words[c.i], start: round3(c.start), end: round3(c.end) };
      set({ words, lines: linesOf(words, song.doc) });
      const base = ensureRevision();
      if (base) set({ revision: withTimings(base) });
      scheduleSave();
    },

    setEdgeAtPlayhead: (edge, i) => {
      const { selected, words, time } = get();
      const at = i ?? selected;
      if (at === null) {
        toast.message('Select a word first (click it), then press S or E at the playhead');
        return;
      }
      const w = words[at];
      if (!w) return;
      if (edge === 'start') get().setTimes([{ i: w.i, start: Math.min(time, w.end - MIN_WORD), end: w.end }]);
      else get().setTimes([{ i: w.i, start: w.start, end: Math.max(time, w.start + MIN_WORD) }]);
    },

    trimWord: (i, side) => {
      const w = get().words[i];
      if (!w || w.end - w.start <= TRIM_TO) return;
      get().selectWord(i);
      if (side === 'end') get().setTimes([{ i, start: w.start, end: w.start + TRIM_TO }]);
      else get().setTimes([{ i, start: w.end - TRIM_TO, end: w.end }]);
    },

    resetWord: i => {
      const o = get().song?.original[i];
      if (o) get().setTimes([{ i, start: o.start, end: o.end }]);
    },

    resetAll: () => {
      const song = get().song;
      if (!song) return;
      const changes = get()
        .words.filter(w => {
          const o = song.original[w.i];
          return o && (o.start !== w.start || o.end !== w.end);
        })
        .map(w => ({ i: w.i, ...song.original[w.i] }));
      get().setTimes(changes);
    },

    toggleDelete: i => {
      const { song } = get();
      const base = ensureRevision();
      if (!song || !base || !song.base[i]) return;
      const deleted = base.deleted ?? [];
      const o = song.original[i];
      const keep = deleted.some(d => d.i === i);
      commit(
        { ...base, deleted: keep ? deleted.filter(d => d.i !== i) : [...deleted, { i, text: song.base[i].text, start: o.start, end: o.end }] },
        keep ? `keeping “${song.base[i].text}”` : `deleting “${song.base[i].text}”`,
      );
    },

    startRewrite: (i, where) => {
      if (audio && !audio.paused) audio.pause();
      set({ editing: { i, where }, selected: i });
    },

    endRewrite: () => set({ editing: null }),

    rewriteWord: (i, text) => {
      const { song } = get();
      set({ editing: null });
      const to = text.trim().replace(/\s+/g, ' ');
      if (!song?.base[i] || !to || to === get().words[i]?.text) return;
      const base = ensureRevision();
      if (!base) return;
      const rest = (base.rewrites ?? []).filter(r => r.i !== i);
      commit({ ...base, rewrites: to === song.base[i].text ? rest : [...rest, { i, from: song.base[i].text, to, start: song.base[i].start }] }, `rewriting “${song.base[i].text}”`);
    },

    pushLine: (i, d) => {
      const { song, words, lines } = get();
      const w = words[i];
      if (!song || !w) return;
      const k = lines.findIndex(l => l.words.some(x => x.i === i));
      const target = lines[k + d];
      if (k < 0 || !target) {
        toast.message(d > 0 ? 'There is no line after this one' : 'There is no line before this one');
        return;
      }
      if ((w.stanza === undefined && w.line === undefined) || (target.stanza === undefined && target.line === undefined)) {
        toast.message('This transcript has no stanza and line numbers to move words between');
        return;
      }
      const base = ensureRevision();
      if (!base) return;
      // the word takes the words after it (next line) or before it (previous line) along, so every line stays in one piece
      const moving = lines[k].words.filter(x => (d > 0 ? x.i >= i : x.i <= i));
      const moves = new Map((base.lineMoves ?? []).map(m => [m.i, m]));
      const to = { stanza: target.stanza, line: target.line };
      for (const x of moving) {
        const o = song.base[x.i];
        if (o.stanza === to.stanza && o.line === to.line) moves.delete(x.i);
        else moves.set(x.i, { i: x.i, text: o.text, from: { stanza: o.stanza, line: o.line }, to, toLine: target.text } satisfies LineMove);
      }
      commit({ ...base, lineMoves: [...moves.values()].sort((a, b) => a.i - b.i) }, d > 0 ? 'the push to the next line' : 'the push to the previous line');
      get().selectWord(i);
    },

    splitLineAt: i => {
      const r = splitLine(get().lines, i);
      if ('error' in r) {
        toast.message(RELINE_HINTS[r.error]);
        return;
      }
      reline(r, 'the split');
      // the caret starts the new line, as Enter leaves it in a text editor
      get().setCaret({ i, end: false });
    },

    joinLineUp: k => {
      const r = joinLine(get().lines, k);
      if ('error' in r) {
        toast.message(RELINE_HINTS[r.error]);
        return;
      }
      reline(r, 'the join');
      // the caret stays where the two lines meet
      get().setCaret({ i: r.edit.i, end: false });
    },

    undo: () => {
      const { undoStack, revision } = get();
      const to = undoStack.at(-1);
      if (!to || !revision) {
        toast.message('Nothing to undo');
        return;
      }
      set(s => ({ undoStack: s.undoStack.slice(0, -1), redoStack: [...s.redoStack, snapshotOf(revision, to.label)] }));
      restore(to);
      toast.message(`Undid ${to.label}`);
    },

    redo: () => {
      const { redoStack, revision } = get();
      const to = redoStack.at(-1);
      if (!to || !revision) {
        toast.message('Nothing to redo');
        return;
      }
      set(s => ({ redoStack: s.redoStack.slice(0, -1), undoStack: [...s.undoStack, snapshotOf(revision, to.label)] }));
      restore(to);
      toast.message(`Redid ${to.label}`);
    },

    undoRewrite: i => {
      const base = get().revision;
      if (base) commit({ ...base, rewrites: (base.rewrites ?? []).filter(r => r.i !== i) }, 'undoing the rewrite');
    },

    undoLineMoves: is => {
      const base = get().revision;
      if (base) commit({ ...base, lineMoves: (base.lineMoves ?? []).filter(m => !is.includes(m.i)) }, 'putting the words back on their line');
    },

    restoreWord: i => {
      const base = get().revision;
      if (!base) return;
      commit({ ...base, rewrites: (base.rewrites ?? []).filter(r => r.i !== i), deleted: (base.deleted ?? []).filter(d => d.i !== i) }, 'undoing the word’s edits');
      get().resetWord(i);
    },

    toggleClean: async () => {
      const { song, revision, root } = get();
      if (!song) return;
      // a Library song's mark is on its entry, for everyone: asked first
      if (song.entry.library && root?.library) return askClean();
      const clean = !song.entry.clean;
      try {
        const dir = await getSubdir(song.dir, revisionsDirOf(song.entry), clean);
        if (clean && dir) {
          const mark: CleanMark = { schema: 'mediamake.transcript-clean/v1', song: song.entry.title, transcript: song.entry.transcript, words: song.base.length, markedAt: now() };
          await writeFileIn(dir, CLEAN_FILE, JSON.stringify(mark, null, 2) + '\n');
        } else if (dir) await removeFileIn(dir, CLEAN_FILE);
        const entry = { ...song.entry, clean };
        set(s => ({ song: s.song?.entry.id === entry.id ? { ...s.song, entry } : s.song, songs: s.songs.map(x => (x.id === entry.id ? entry : x)) }));
        const pending = revision && revision.status !== 'done' ? changeCount(revision) : 0;
        if (!clean) toast.message(`${songName(entry)} is no longer marked clean`);
        else if (pending) toast.message(`Marked clean · ${revision!.id} still has ${pending} change${pending === 1 ? '' : 's'} for Claude to apply`);
        else toast.success(`${songName(entry)} is marked clean`);
      } catch (err) {
        toast.error(`Could not ${clean ? 'mark' : 'unmark'} it clean: ${err instanceof Error ? err.message : String(err)}`);
      }
    },

    addMark: kind => {
      const { words, lines, time, lead, selected } = get();
      const base = ensureRevision();
      if (!base) return;
      if (audio && !audio.paused) audio.pause();
      // the word the user means: the selected one, else the one on screen now
      const w = selected !== null ? words[selected] : wordNear(words, lines, time + lead);
      const l = w ? lines.find(x => x.words.some(y => y.i === w.i)) : null;
      const mark: Mark = {
        id: uid(),
        kind,
        at: round3(selected !== null && w ? w.start : time),
        ...(w ? { word: { i: w.i, text: w.text, start: w.start, end: w.end } } : {}),
        ...(l ? { line: { stanza: l.stanza, line: l.line, text: l.text } } : {}),
        note: '',
        createdAt: now(),
      };
      set({ revision: withTimings({ ...base, status: 'open', marks: [...base.marks, mark] }), focusMark: mark.id });
      scheduleSave();
    },

    markLine: (kind, key) => {
      const { words, lines, time, lead, selected } = get();
      const l =
        key !== undefined
          ? lines.find(x => x.key === key)
          : selected !== null
            ? lines.find(x => x.words.some(y => y.i === selected))
            : lines[momentAt(words, lines, time + lead).line];
      if (!l) return;
      const base = ensureRevision();
      if (!base) return;
      if (audio && !audio.paused) audio.pause();
      const mark: Mark = {
        id: uid(),
        kind,
        at: round3(l.start),
        line: { stanza: l.stanza, line: l.line, text: l.text, whole: true, start: round3(l.start), end: round3(l.end) },
        note: '',
        createdAt: now(),
      };
      set({ revision: withTimings({ ...base, status: 'open', marks: [...base.marks, mark] }), focusMark: mark.id });
      scheduleSave();
    },

    updateMark: (id, note) => {
      const r = get().revision;
      if (!r) return;
      set({ revision: { ...r, marks: r.marks.map(m => (m.id === id ? { ...m, note } : m)), updatedAt: now() } });
      scheduleSave();
    },

    setMarkKind: (id, kind) => {
      const r = get().revision;
      if (!r) return;
      set({ revision: { ...r, marks: r.marks.map(m => (m.id === id ? { ...m, kind } : m)), updatedAt: now() } });
      scheduleSave();
    },

    removeMark: id => {
      const r = get().revision;
      if (!r) return;
      set({ revision: { ...r, marks: r.marks.filter(m => m.id !== id), updatedAt: now() } });
      scheduleSave();
    },

    setFocusMark: focusMark => set({ focusMark }),

    setStatus: status => {
      const r = ensureRevision();
      if (!r) return;
      set({ revision: withTimings({ ...r, status }) });
      scheduleSave();
    },

    copyInstructions: async () => {
      const r = get().revision;
      if (!changeCount(r)) {
        toast.message('Nothing marked or changed yet');
        return;
      }
      await get().flushSave();
      const text = instructionsOf(get().revision ?? r!);
      try {
        await navigator.clipboard.writeText(text);
        toast.success('Copied: paste it in the chat with Claude');
      } catch {
        window.prompt('Copy these instructions:', text);
      }
    },

    flushSave: async opts => {
      const pending = !!saveTimer;
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      const { revision, song } = get();
      if (!revision || !song) return;
      let key = `${song.entry.id}/${revision.id}`;
      // nothing to save until the first change; a revision on disk taken back to nothing is written again, so it says so
      if (!changeCount(revision) && revision.status === 'open' && !written.has(key)) return;
      // it says what it said when opened or last written: leaving a song only looked at (or ⌘S, or hiding the tab) writes
      // nothing, and can't put this copy over edits saved since in another tab
      if (savedAs.get(key) === revisionContent(withTimings(revision))) {
        // an edit taken back: what is saved still says it
        if (pending) set({ saveState: 'saved' });
        return;
      }
      set({ saveState: 'saving' });
      try {
        const dir = await getSubdir(song.dir, revisionsDirOf(song.entry), true);
        if (!dir) throw new Error('Could not create the revisions folder');
        // Claude may have applied this revision (and marked it done) or changed the transcript while the song was open:
        // then these edits' word numbers are the old file's, and writing them would undo the done mark
        const onDisk = written.has(key) ? await readJsonIn<TranscriptRevision>(dir, revisionFileName(revision.id)).catch(() => null) : null;
        const applied = onDisk?.data.status === 'done' ? onDisk.data : null;
        const transcript = await readFileIn(song.dir, song.entry.transcript);
        if (applied || (transcript && transcript.lastModified !== song.modified)) {
          await saveOnto(dir, revision, applied, opts?.reload !== false);
          return;
        }
        let rev = withTimings(revision);
        if (!written.has(key)) {
          // a new revision takes the next free number, after every rev-NNN.json in the folder
          const free = (await lastRevisionNumber(dir)) + 1;
          if (revisionNumber(revisionFileName(rev.id)) < free) {
            rev = { ...rev, id: revisionIdOf(free) };
            key = `${song.entry.id}/${rev.id}`;
            set(s => (s.song === song ? { song: { ...song, nextRev: free + 1 } } : {}));
          }
        }
        await writeFileIn(dir, revisionFileName(rev.id), JSON.stringify(rev, null, 2) + '\n');
        await writeFileIn(dir, `${rev.id}.md`, revisionToMarkdown(rev));
        written.add(key);
        savedAs.set(key, revisionContent(rev));
        // a newer edit may have landed while writing: keep it (under the number it was saved as), it saves next
        const latest = get().revision;
        if (latest === revision) set({ revision: rev });
        else if (latest && latest.id !== rev.id && latest.id === revision.id) set({ revision: { ...latest, id: rev.id } });
        set({ saveState: 'saved' });
      } catch (err) {
        set({ saveState: 'error' });
        toast.error(`Could not save the revision: ${err instanceof Error ? err.message : String(err)}`);
      }
    },

    setShortcutsOpen: shortcutsOpen => set({ shortcutsOpen }),
  };
});
