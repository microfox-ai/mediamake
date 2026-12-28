import { TRANSCRIPT_SUFFIX, type SongEntry } from './types';

/*
 * The Transcript Cleaner and the Cloud Library (docs/library.md): a song's transcript is cleaned straight from a Songs
 * entry (Open library), and a folder's songs show whether their transcript is the one in the Library (sync status).
 *
 * Where things live for a song opened from the Library:
 * - the transcript and the master come from the entry, and are kept in this browser's own storage (the origin private
 *   file system) while it is cleaned, so the screen works on them as on a folder;
 * - revisions are saved there too, as they are beside a folder's transcript: they save as the user works, and the
 *   Library is never written without a person's yes;
 * - Save to Library writes the open revision into the transcript and replaces the entry's transcript, on a click that
 *   says what changes;
 * - the clean mark is on the entry (`extra.transcriptClean`), so the whole team sees it, tied to the SHA-256 of the
 *   transcript it was given to: a new transcript is not clean until someone marks it again. Marking is a click too;
 * - every change names the entry's revision as the song was opened. When the entry moved on meanwhile but its
 *   transcript did not (someone marked it clean, or changed a field), the screen takes the new revision and asks
 *   again by itself (`caughtUp`); only a changed transcript has the song opened again.
 */

/** The entry's key (under `extra`) that holds its transcript's clean mark. */
export const CLEAN_KEY = 'transcriptClean';

/** A file in an entry's slot, as the screen needs it. */
export interface SlotSummary {
  name: string;
  sha256: string;
  size: number;
  /** When it was put in the slot. */
  addedAt: string;
  madeFrom?: { sha256: string; tool?: string; params?: string };
}

/** An entry's transcript, marked clean by someone who went through it: for the transcript with that SHA-256 only. */
export interface CloudCleanMark {
  schema: 'mediamake.transcript-clean/v1';
  sha256: string;
  words: number;
  markedAt: string;
}

/** A Songs entry as the screen lists it: what it is, and its transcript, master and preview. */
export interface LibrarySong {
  slug: string;
  title: string;
  /** The entry's revision, sent back with a save so a change made meanwhile is not overwritten. */
  rev: number;
  updatedAt: string;
  transcript?: SlotSummary;
  master?: SlotSummary;
  /** A small copy of the master to listen to: what the screen plays when the song has one. */
  preview?: SlotSummary;
  clean?: CloudCleanMark;
  /** Who wrote the song, as its DistroKid details say (one song's read only): who to ask about a wording. */
  songwriters?: string[];
}

/** A Songs collection the account can open: in one of its spaces, or shared with one. */
export interface LibraryCollection {
  /** The space to name in calls (for a shared collection: the space it was opened to). */
  space: string;
  spaceName: string;
  /** Its id in that space. */
  collection: string;
  name: string;
  entries: number;
  /** Who shares it, when another space does. */
  sharedBy?: string;
}

/** The place a song opened from the Library is in, kept on the screen's root. */
export interface LibraryPlace extends LibraryCollection {
  /** The caller may change its entries (the space's owner or an editor, or an editor share). */
  mayWrite: boolean;
}

/** What the screen keeps of the entry behind a song opened from the Library. */
export interface LibraryRef {
  slug: string;
  title: string;
  rev: number;
  transcript: SlotSummary;
  master?: SlotSummary;
  preview?: SlotSummary;
  clean?: CloudCleanMark;
  songwriters?: string[];
}

/** The file of a song the screen plays: its preview (a tenth of the master to download), else its master. */
export const playedOf = <T extends { master?: SlotSummary; preview?: SlotSummary }>(song: T | undefined): SlotSummary | undefined => song?.preview ?? song?.master;

/** A song's writers from its DistroKid details ("Name (Music and lyrics)"), each once: a list, or one line. */
export function songwritersOf(distrokid: unknown): string[] {
  const raw = (distrokid as { songwriters?: unknown } | null | undefined)?.songwriters;
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return [...new Set(list.filter((w): w is string => typeof w === 'string').map(w => w.trim()).filter(Boolean))];
}

export const isCloudClean = (song: Pick<LibrarySong, 'clean' | 'transcript'>) => !!song.clean && !!song.transcript && song.clean.sha256 === song.transcript.sha256;

/** A clean mark as an entry keeps it, or null when the value isn't one. */
export function cleanMarkOf(raw: unknown): CloudCleanMark | null {
  const m = raw as Partial<CloudCleanMark> | null;
  if (!m || typeof m !== 'object' || typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) return null;
  return { schema: 'mediamake.transcript-clean/v1', sha256: m.sha256, words: Number(m.words) || 0, markedAt: String(m.markedAt ?? '') };
}

/** A file name the song's transcript is kept under on the screen: the slot's own when it is a transcript's, else the title's. */
export function transcriptNameOf(song: Pick<LibrarySong, 'title' | 'slug'> & { transcript?: Pick<SlotSummary, 'name'> }): string {
  const own = song.transcript?.name.split(/[\\/]/).pop() ?? '';
  if (own.endsWith(TRANSCRIPT_SUFFIX)) return own;
  const stem = (song.title || song.slug).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || song.slug;
  return `${stem}${TRANSCRIPT_SUFFIX}`;
}

/** The song as the screen's song list holds it. */
export function songOfEntry(place: Pick<LibraryCollection, 'space' | 'collection'>, song: LibrarySong & { transcript: SlotSummary }): SongEntry {
  const transcript = transcriptNameOf(song);
  return {
    id: `library:${place.space}/${place.collection}/${song.slug}`,
    title: transcript.slice(0, -TRANSCRIPT_SUFFIX.length),
    folder: song.slug,
    transcript,
    audio: playedOf(song)?.name.split(/[\\/]/).pop() ?? null,
    clean: isCloudClean(song),
    library: { slug: song.slug, title: song.title, rev: song.rev, transcript: song.transcript, ...(song.master && { master: song.master }), ...(song.preview && { preview: song.preview }), ...(song.clean && { clean: song.clean }), ...(song.songwriters?.length && { songwriters: song.songwriters }) },
  };
}

/**
 * A song the screen holds, brought up to its entry after the Library refused a change to it (the entry moved on since
 * the song was opened). When the entry's transcript is still the one the screen works on, only something else changed
 * (a field, the clean mark, another file): the song takes the entry's revision, title and clean mark, and the change
 * can be asked again. Null when the transcript itself changed (the song has to be opened again), or nothing moved.
 */
export function caughtUp(song: SongEntry, entry: LibrarySong): SongEntry | null {
  const lib = song.library;
  if (!lib || !entry.transcript || entry.transcript.sha256 !== lib.transcript.sha256 || entry.rev === lib.rev) return null;
  const { clean: _was, ...rest } = lib;
  return { ...song, clean: isCloudClean(entry), library: { ...rest, title: entry.title, rev: entry.rev, ...(entry.clean && { clean: entry.clean }) } };
}

/** The name a song goes by on the screen: its title for a Library song, else its folder. */
export const songName = (s: Pick<SongEntry, 'folder' | 'title' | 'library'>) => (s.library ? s.library.title : s.folder || s.title);

/* ---------- a folder's songs against a Songs collection ---------- */

/** Letters and digits only, without case: "Break Out Of The Pack!" and "break out of the pack" are the same title. */
export const titleKey = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

const fileKey = (name: string) => name.split(/[\\/]/).pop()!.toLowerCase();

/**
 * The entry each of a folder's songs is, by what the Library holds: the transcript's file name, else the master's
 * (the audio beside it), else the title (the song's folder, else its transcript's name). Songs with none stay out.
 */
export function matchSongs(local: Pick<SongEntry, 'id' | 'title' | 'folder' | 'transcript' | 'audio'>[], entries: LibrarySong[]): Map<string, LibrarySong> {
  const byTranscript = new Map<string, LibrarySong>();
  const byMaster = new Map<string, LibrarySong>();
  const byTitle = new Map<string, LibrarySong>();
  for (const e of entries) {
    if (e.transcript) byTranscript.set(fileKey(e.transcript.name), e);
    if (e.master) byMaster.set(fileKey(e.master.name), e);
    if (!byTitle.has(titleKey(e.title))) byTitle.set(titleKey(e.title), e);
  }
  const out = new Map<string, LibrarySong>();
  for (const s of local) {
    const hit =
      byTranscript.get(fileKey(s.transcript)) ??
      (s.audio ? byMaster.get(fileKey(s.audio)) : undefined) ??
      (s.folder ? byTitle.get(titleKey(s.folder)) : undefined) ??
      byTitle.get(titleKey(s.title));
    if (hit) out.set(s.id, hit);
  }
  return out;
}

/**
 * Whether a folder's transcript is the one in its Songs entry, by the files' SHA-256:
 * - same: the Library has these very bytes;
 * - changed: the file here changed since it went up (it was changed after the Library's was put there);
 * - library-newer: the Library's was put there after this file last changed (someone saved it from the Library);
 * - no-transcript: the entry has no transcript yet;
 * - not-in-library: no entry is this song.
 */
export type SyncState = 'same' | 'changed' | 'library-newer' | 'no-transcript' | 'not-in-library';

export interface SyncInfo {
  state: SyncState;
  /** The entry it was compared with. */
  entry?: Pick<LibrarySong, 'slug' | 'title'>;
  /** Clean in the Library (the entry's mark is for its transcript as it is). */
  cloudClean?: boolean;
}

export function syncOf(local: { sha256: string; modified: number }, entry: LibrarySong | undefined): SyncInfo {
  if (!entry) return { state: 'not-in-library' };
  const ref = { slug: entry.slug, title: entry.title };
  if (!entry.transcript) return { state: 'no-transcript', entry: ref };
  const cloudClean = isCloudClean(entry);
  if (entry.transcript.sha256 === local.sha256) return { state: 'same', entry: ref, cloudClean };
  const added = Date.parse(entry.transcript.addedAt);
  return { state: Number.isFinite(added) && added > local.modified ? 'library-newer' : 'changed', entry: ref, cloudClean };
}

export const SYNC_LABELS: Record<SyncState, string> = {
  same: 'In the Library as it is here',
  changed: 'Changed here since it went up to the Library',
  'library-newer': 'The Library has another version, saved after this file last changed',
  'no-transcript': 'In the Library, without a transcript',
  'not-in-library': 'Not in the Library',
};

/** A file's SHA-256, as hex: the Library keeps every file under it. */
export async function sha256Hex(data: Blob | string | ArrayBuffer): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Blob ? await data.arrayBuffer() : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
