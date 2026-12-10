/**
 * Saved looks: a score a person liked on the Lyric Maker, saved by name in the Cloud Library's Lyric
 * looks collection (lib/cloud-library/templates.ts, LYRIC_LOOKS), used again on any song and shared by
 * link. Pure: the page's looks store (components/lyric-maker/looks-store.ts) makes the calls.
 *
 * Two links carry a look. `?look=<space>/<entry>` names a saved one, for whoever can open that space's
 * Library. `?s=<score>` carries the score itself (base64url of its JSON), so it needs no account. Both
 * are someone else's text: they are checked here before anything reads them.
 */
import { SLUG, slugOf } from '../cloud-library';
import type { EntryRow } from '../cloud-library/view';
import { styleOf, unknownStyles } from './score';
import { nextTypeFile, typeFileText, type TypeFile, type TypeSave } from './type-file';
import type { TypeScore } from './types';

/** The collection's id, and its template's. */
export const LOOKS = 'lyric-looks';
/** The collection's name, as the Library's sentence says it. */
export const LOOKS_NAME = 'Lyric looks';
/** The file slot that holds the look. */
export const LOOK_SLOT = 'look';
/** The longest `?s=` a link carries. */
export const MAX_PARAM = 4000;

/* ---------- Fields ---------- */

/** The distinct styles of a score, the default's first (a style with options counts once). */
const stylesOf = (score: TypeScore): string[] => {
  const ids = [score.default, ...Object.entries(score).filter(([key]) => key !== 'default').map(([, ref]) => ref)].map(ref => styleOf(ref)?.id).filter((id): id is string => !!id);
  return [...new Set(ids)];
};

/** The sections a score sets, in its order, without the default. */
const sectionsOf = (score: TypeScore): string[] => Object.entries(score).filter(([key, ref]) => key !== 'default' && ref !== undefined).map(([key]) => key);

/** A look's fields as the Library keeps them: what the person wrote, and the styles and sections worked out from the score. */
export const lookFields = (score: TypeScore, extra: { name: string; suits?: string; notes?: string; madeOn?: string; engine: string }): Record<string, unknown> => {
  const text = (value: string | undefined) => value?.trim() || undefined;
  const out: Record<string, unknown> = { name: extra.name.trim(), styles: stylesOf(score) };
  const sections = sectionsOf(score);
  if (sections.length) out.sections = sections;
  for (const key of ['suits', 'notes', 'madeOn'] as const) {
    const value = text(extra[key]);
    if (value) out[key] = value;
  }
  out.engine = extra.engine;
  return out;
};

/** The look's file: type.json's shape (mediamake.type-score/v1) without `earlier`. */
export const lookFileText = (now: TypeSave): string => typeFileText(nextTypeFile(null, now));

/** A look's file name: its name, without the characters a file name can't hold. */
export const lookFileName = (name: string): string => `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 120) || 'look'}.json`;

/** A look's name read back from its file's name. */
export const nameOfFile = (fileName: string | undefined): string | null => (fileName ? fileName.replace(/\.json$/i, '').trim() || null : null);

/* ---------- Laying a look on a song ---------- */

/** A look laid on a song: its score, the styles the shelf lacks, and the sections this song does not have. */
export const applyLook = (file: TypeFile, shelfIds: readonly string[], songSections: string[]): { score: TypeScore; missing: string[]; unused: string[] } => {
  const has = new Set(songSections);
  return { score: file.score, missing: unknownStyles(file.score, shelfIds), unused: sectionsOf(file.score).filter(section => !has.has(section)) };
};

/* ---------- ?look= ---------- */

/** A space's id: the Library's project ids. */
const SPACE_ID = /^[0-9a-f]{24}$/;

export const lookRef = (space: string, entry: string): string => `${space}/${entry}`;

/** The ?look= value as a space and an entry, each checked against the Library's own id patterns; null otherwise. */
export const readLookRef = (value: string | null): { space: string; entry: string } | null => {
  const parts = (value ?? '').split('/');
  if (parts.length !== 2) return null;
  const [space, entry] = parts;
  return SPACE_ID.test(space) && SLUG.test(entry) ? { space, entry } : null;
};

/* ---------- ?s= ---------- */

const toBase64url = (text: string): string => {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64url = (value: string): string | null => {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4));
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
  } catch {
    return null;
  }
};

/** Keys that would reach an object's prototype. */
const PROTO = new Set(['__proto__', 'constructor', 'prototype']);
/** A section label: letters (any script, with their marks), digits, spaces, `-` and `_`, starting with a letter or digit. */
const SECTION = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]{0,39}$/u;
/** A style's id, as the shelf writes them: no slash, no dot. */
export const STYLE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** An option's name, one part of a dotted name. */
const OPTION_KEY = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
/** The deepest a dotted option name goes (`a.b.c`). */
const OPTION_DEPTH = 3;

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;

/** A string is at most 500 characters, as the cards' text options allow (score.ts allowed). */
const isScalar = (value: unknown) => typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= 500);

/** Options: JSON scalars, or groups of them as dotted option names make (`comet.speed` → { comet: { speed } }). */
const isOptions = (value: unknown, depth = 1): boolean =>
  isPlain(value) &&
  Object.entries(value).every(([key, inner]) => OPTION_KEY.test(key) && !PROTO.has(key) && (isScalar(inner) || (depth < OPTION_DEPTH && isOptions(inner, depth + 1))));

const isSafeRef = (value: unknown): boolean =>
  (typeof value === 'string' && STYLE_ID.test(value)) || (Array.isArray(value) && value.length === 2 && typeof value[0] === 'string' && STYLE_ID.test(value[0]) && isOptions(value[1]));

/** Only a score: a default, section labels of safe characters, each a style id or [id, options]. */
/** A score safe to take from someone else (a link, another person's look): safe ids and keys, scalar values, no prototype key. */
export const isSafeScore = (value: unknown): value is TypeScore =>
  isPlain(value) &&
  'default' in value &&
  Object.keys(value).length <= 60 &&
  Object.entries(value).every(([key, ref]) => !PROTO.has(key) && (key === 'default' || SECTION.test(key)) && isSafeRef(ref));

/** The first section whose name a link or a look can't carry (isSafeScore would refuse the score on the way in); null when all can. */
export const unsharableSection = (score: TypeScore): string | null => Object.keys(score).find(key => key !== 'default' && !SECTION.test(key)) ?? null;

/** What "Copy share link" and "Save as a look" say instead of writing a score with that section. */
export const unsharableSentence = (section: string): string =>
  `The section "${section}" can't be shared: a section's name can hold only letters, digits, spaces, - and _, up to 40 characters.`;

/** A score packed into a link (base64url of its JSON), for a share that needs no account. Null when it is over 4,000 characters. */
export const scoreToParam = (score: TypeScore): string | null => {
  const param = toBase64url(JSON.stringify(score));
  return param.length > MAX_PARAM ? null : param;
};

/** The score a link carries; null for anything that is not a score (a link is someone else's text). */
export const scoreFromParam = (value: string | null): TypeScore | null => {
  if (!value || value.length > MAX_PARAM) return null;
  const text = fromBase64url(value);
  if (text === null) return null;
  try {
    const raw: unknown = JSON.parse(text);
    return isSafeScore(raw) ? raw : null;
  } catch {
    return null;
  }
};

/**
 * What a link brings: `?s=` over `?look=` over `?style=` (the page reads `?style=` itself). A parameter
 * that can't be read is listed under `bad` and the next one is tried; a bad `?look=` is never called.
 */
export const readLink = (params: URLSearchParams): { score?: TypeScore; look?: { space: string; entry: string }; bad: ('s' | 'look')[] } => {
  const bad: ('s' | 'look')[] = [];
  if (params.has('s')) {
    const score = scoreFromParam(params.get('s'));
    if (score) return { score, bad };
    bad.push('s');
  }
  if (params.has('look')) {
    const look = readLookRef(params.get('look'));
    if (look) return { look, bad };
    bad.push('look');
  }
  return { bad };
};

/** The address's query (no `?`) without the link's look and score: the page no longer shows what they brought. */
export const dropLinkKeys = (search: string): string => {
  const params = new URLSearchParams(search);
  params.delete('s');
  params.delete('look');
  return params.toString();
};

/* ---------- Saving ---------- */

/** The sentence the Library asks before a save; the dialog's button is the person's yes. */
export const saveSentence = (i: { name: string; space: string; made: boolean; replace?: boolean }): string =>
  i.replace
    ? `Replace the look "${i.name}" in the ${LOOKS_NAME} collection of the ${i.space} space (cloud)? What it holds now stays in its history.`
    : `Add the new look "${i.name}" to the ${LOOKS_NAME} collection of the ${i.space} space (cloud)${i.made ? ` and make the ${LOOKS_NAME} collection there` : ''}?`;

/** The name itself when no look has it (any case, the same id), else "<name> 2", 3… */
export const freeName = (name: string, taken: string[]): string => {
  const ids = new Set(taken.map(t => slugOf(t, '')));
  if (!ids.has(slugOf(name, ''))) return name;
  for (let n = 2; ; n++) if (!ids.has(slugOf(`${name} ${n}`, ''))) return `${name} ${n}`;
};

/** The look a name would replace in a list of a space's looks (the same id), or undefined. */
export const lookNamed = <T extends { name: string }>(looks: T[], name: string): T | undefined => looks.find(look => slugOf(look.name, '') === slugOf(name, ''));

/* ---------- My looks ---------- */

/** A look as My looks lists it: from a Library list's row, with no file read. */
export type LookRow = {
  /** `<collection>/<entry>` in the space it was listed in */
  ref: string;
  /** the space's id */
  space: string;
  spaceName: string;
  entry: string;
  name: string;
  /** the default's first: the card draws it */
  styles: string[];
  sections: string[];
  suits?: string;
  notes?: string;
  madeOn?: string;
  card: string;
  /** a collection another space shares, by whom */
  sharedBy?: string;
  /** listed from a collection shared with the space, not its own: used, never saved into */
  shared?: boolean;
};

const listOf = (value: string | string[] | undefined): string[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/** A Library list's row as a look; null for a row that isn't one. */
export const lookRowOf = (row: EntryRow): LookRow | null => {
  const [, entry] = row.ref.split('/');
  if (!entry || !row.spaceId) return null;
  const fact = (key: string) => (typeof row.facts[key] === 'string' ? (row.facts[key] as string) : undefined);
  return {
    ref: row.ref,
    space: row.spaceId,
    spaceName: row.space ?? '',
    entry,
    name: row.title,
    styles: listOf(row.facts.styles),
    sections: listOf(row.facts.sections),
    ...(fact('suits') && { suits: fact('suits') }),
    ...(fact('notes') && { notes: fact('notes') }),
    ...(fact('madeOn') && { madeOn: fact('madeOn') }),
    card: row.card,
    ...(row.sharedBy && { sharedBy: row.sharedBy }),
  };
};

/** The looks the search box leaves: every word in the name, the styles (by id or name), what it suits, the notes or its card. */
export const filterLooks = <T extends LookRow>(looks: T[], q: string | undefined, styleName: (id: string) => string): T[] => {
  const words = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return looks;
  return looks.filter(look => {
    const hay = [look.name, ...look.styles, ...look.styles.map(styleName), look.suits, look.notes, look.card].filter(Boolean).join(' ').toLowerCase();
    return words.every(word => hay.includes(word));
  });
};
