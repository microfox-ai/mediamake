/**
 * projects/<slug>/video/type.json, the one file Typokinetics writes on a computer: the score a
 * person tried on the song, for the superset skill to put into the project's storyboard. A save keeps
 * what was there before under `earlier` (ten at most), and reads the file again first, so a score
 * Claude or another tab saved meanwhile is never written over unseen.
 */
import type { ProjectSource } from '../remotion-editor/source';
import { tidy } from './score';
import type { ShelfCard } from './shelf';
import type { Region, StyleRef, TypeScore } from './types';

export const TYPE_SCHEMA = 'mediamake.type-score/v1';

export type TypeFile = {
  schema: typeof TYPE_SCHEMA;
  /** tidy: only what differs from each card's defaults */
  score: TypeScore;
  /** only when the person moved it from the project's own */
  region?: Region;
  picture?: 'dark' | 'light';
  /** ISO time */
  savedAt: string;
  /** the page that saved it, by the name it had first (Lyric Maker): kept, so files saved before it was renamed Typokinetics still read */
  from: 'lyric-maker';
  /** the engine.json version the score was tried on */
  engine: string;
  /** newest first, at most 10 */
  earlier?: { score: TypeScore; savedAt: string }[];
};

/** What a save puts on top. */
export type TypeSave = { score: TypeScore; region?: Region; picture?: 'dark' | 'light'; engine: string; savedAt: string };

/** How many earlier scores a file keeps. */
const EARLIER = 10;

/**
 * The only path the page writes: one project's video/type.json. The slug is one plain folder name: no
 * slash or backslash, no %-escape, not "." or ".." or any name starting with a dot. The folder source,
 * the dev server's files and its PUT route all check this one pattern.
 */
export const TYPE_PATH = /^projects\/(?!\.)[^/\\%\0]+\/video\/type\.json$/;

export const typePath = (slug: string) => `projects/${slug}/video/type.json`;

/* ---------- Reading ---------- */

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const isStyleRef = (value: unknown): value is StyleRef =>
  typeof value === 'string' || (Array.isArray(value) && value.length === 2 && typeof value[0] === 'string' && isObject(value[1]));

const isScore = (value: unknown): value is TypeScore =>
  isObject(value) && 'default' in value && Object.values(value).every(isStyleRef);

const isRegion = (value: unknown): value is Region =>
  isObject(value) && ['x', 'y', 'width', 'height'].every(k => typeof value[k] === 'number' && Number.isFinite(value[k]));

/** The file's text as a TypeFile, or null when it is missing, not JSON, another schema, or has no score. */
export const parseTypeFile = (text: string | null): TypeFile | null => {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.schema !== TYPE_SCHEMA || !isScore(raw.score)) return null;
  const earlier = Array.isArray(raw.earlier)
    ? raw.earlier
        .filter((e): e is { score: TypeScore; savedAt: string } => isObject(e) && isScore(e.score) && typeof e.savedAt === 'string')
        .map(e => ({ score: e.score, savedAt: e.savedAt }))
    : [];
  return {
    schema: TYPE_SCHEMA,
    score: raw.score,
    ...(isRegion(raw.region) && { region: { x: raw.region.x, y: raw.region.y, width: raw.region.width, height: raw.region.height } }),
    ...((raw.picture === 'dark' || raw.picture === 'light') && { picture: raw.picture }),
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '',
    from: 'lyric-maker',
    engine: typeof raw.engine === 'string' ? raw.engine : '',
    ...(earlier.length && { earlier: earlier.slice(0, EARLIER) }),
  };
};

/* ---------- Writing ---------- */

/** JSON with object keys sorted, so the same score in any key order is the same text. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_k, v) => (isObject(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v));

export const sameScore = (a: TypeScore, b: TypeScore) => stable(a) === stable(b);

/** Whether saving `now` over `onDisk` would change nothing a person sees: the same score, region and picture. */
export const nothingNew = (onDisk: TypeFile | null, now: TypeSave): boolean =>
  !!onDisk && sameScore(onDisk.score, now.score) && stable(onDisk.region ?? null) === stable(now.region ?? null) && (onDisk.picture ?? null) === (now.picture ?? null);

/** The file to write: the new score on top, what was on disk kept under `earlier` (never dropped silently). */
export const nextTypeFile = (onDisk: TypeFile | null, now: TypeSave): TypeFile => {
  const earlier = onDisk
    ? sameScore(onDisk.score, now.score)
      ? (onDisk.earlier ?? [])
      : [{ score: onDisk.score, savedAt: onDisk.savedAt }, ...(onDisk.earlier ?? [])].slice(0, EARLIER)
    : [];
  return {
    schema: TYPE_SCHEMA,
    score: now.score,
    ...(now.region && { region: now.region }),
    ...(now.picture && { picture: now.picture }),
    savedAt: now.savedAt,
    from: 'lyric-maker',
    engine: now.engine,
    ...(earlier.length && { earlier }),
  };
};

/** The file's text as written: two-space JSON and a newline at the end. */
export const typeFileText = (file: TypeFile): string => `${JSON.stringify(file, null, 2)}\n`;

/* ---------- A project landing ---------- */

/** What a person sees of a score on the page, as type.json keeps it: the score, the region, dark or light. */
export type PageLook = { score: TypeScore; region: Region | null; picture: 'dark' | 'light' };

/** Whether two looks are the same once their scores are tidy (an option at its card's default, or [id, {}], is no difference). */
export const sameLook = (a: PageLook, b: PageLook, cards: ShelfCard[]): boolean =>
  sameScore(tidy(a.score, cards), tidy(b.score, cards)) && stable(a.region) === stable(b.region) && a.picture === b.picture;

/**
 * What a project's landing pick does with its type.json:
 * - never landed in this visit (the first pick, with or without ?style=; or another project): `load` the
 *   file when there is one, `none` when there is none, `unreadable` when it can't be read;
 * - landed before, the page changed since that landing or the last save (`left`): `keep` the page's,
 *   when there is a file (only "Load the saved one" replaces it);
 * - landed before, the page unchanged: `stay` (nothing changes, nothing is said) when the file's text is
 *   what was last read or written (`tracked`), else `load` it (someone changed it on disk).
 * With no file on disk, or one that can't be read, a project landed before keeps the page as it is.
 */
export const landingChoice = (i: {
  landedBefore: boolean;
  page: PageLook;
  left: PageLook | null;
  tracked: string | null;
  text: string | null;
  file: TypeFile | null;
  cards: ShelfCard[];
}): 'load' | 'keep' | 'stay' | 'none' | 'unreadable' => {
  if (!i.text) return 'none';
  if (!i.file) return 'unreadable';
  if (!i.landedBefore) return 'load';
  if (!i.left || !sameLook(i.page, i.left, i.cards)) return 'keep';
  return i.text === i.tracked ? 'stay' : 'load';
};

/* ---------- The reread and the write ---------- */

export type SaveCheck = {
  /** the file's text now; null when there is none */
  text: string | null;
  /** it, read; null when there is none or it can't be read */
  file: TypeFile | null;
  /** false when there is a file that is not a type score this page can read */
  readable: boolean;
  /** whether it differs from what the page last read or wrote (`seen`) */
  changed: boolean;
};

/** Reads the file again just before a save and compares it with what the page last read or wrote. */
export const checkBeforeSave = async (source: ProjectSource, slug: string, seen: string | null): Promise<SaveCheck> => {
  const path = typePath(slug);
  const text = (await source.readTexts([path]))[path] ?? null;
  const file = parseTypeFile(text);
  return { text, file, readable: text === null || !!file, changed: text !== seen };
};

/** Writes the next file over `onDisk` (what the person agreed to keep as earlier); its text and modified time. */
export const writeTypeFile = async (
  source: ProjectSource,
  slug: string,
  onDisk: TypeFile | null,
  now: TypeSave,
): Promise<{ file: TypeFile; text: string; mtime: number }> => {
  const file = nextTypeFile(onDisk, now);
  const text = typeFileText(file);
  const mtime = await source.writeText(typePath(slug), text);
  return { file, text, mtime };
};

/* ---------- Words ---------- */

/** When a file was saved, in plain words ("5 minutes ago"). */
export const savedAgo = (iso: string, now: number = Date.now()): string => {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return 'at an unknown time';
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return `on ${new Date(then).toLocaleDateString()}`;
};
