/**
 * The reference study the styles were made from, for the Typokinetics page's References tab.
 *
 * references.json (built by `node tools/typokinetics.mjs references`, committed) holds only what may be
 * in the repo: each record's id, its group, its unit and lead in the shelf's words and its tags that are
 * the shelf's own words. The notes' own text (what a clip does, its motion) stays in the person's study
 * folder: the page reads it from there, in memory, when they open the folder (`readNotes`).
 */
import type { ShelfCard } from './shelf';

/** One record of references.json. */
export type Reference = { id: string; group: string; unit?: string; lead?: string; tags: string[]; pin?: string };

/** A record's notes from the study folder: what it does and its motion, in the study's own words. */
export type Note = Partial<Record<(typeof NOTE_FIELDS)[number], string>>;
/** The notes' fields the page shows, in this order. */
export const NOTE_FIELDS = ['what', 'layout', 'enter', 'sustain', 'exit', 'handover', 'emphasis'] as const;
export type Notes = Map<string, Note>;

/** A record's key: two records can share an id across groups. */
export const refKey = (r: { group: string; id: string }) => `${r.group}/${r.id}`;

/** The study's group in plain words ('neon-text-animation' → 'neon text animation'). */
export const groupWords = (group: string) => group.replace(/[-_]+/g, ' ').trim();

const listOf = (value: string | string[] | undefined): string[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const isString = (value: unknown): value is string => typeof value === 'string';

/** references.json's records, each checked for its shape; anything else is left out. */
export function parseReferences(raw: unknown): Reference[] {
  const records = raw && typeof raw === 'object' && Array.isArray((raw as { records?: unknown }).records) ? (raw as { records: unknown[] }).records : [];
  return records.flatMap(value => {
    const r = value as Record<string, unknown> | null;
    if (!r || !isString(r.id) || !isString(r.group)) return [];
    return [
      {
        id: r.id,
        group: r.group,
        ...(isString(r.unit) && { unit: r.unit }),
        ...(isString(r.lead) && { lead: r.lead }),
        tags: Array.isArray(r.tags) ? r.tags.filter(isString) : [],
        ...(isString(r.pin) && /^https:\/\//.test(r.pin) && { pin: r.pin }),
      },
    ];
  });
}

/** The notes of a study folder's notes/all.json, by `refKey`: only the text fields, only from records with an id and a group. */
export function readNotes(raw: unknown): Notes {
  const notes: Notes = new Map();
  if (!Array.isArray(raw)) return notes;
  for (const value of raw) {
    const r = value as Record<string, unknown> | null;
    if (!r || typeof r !== 'object' || !isString(r.id) || !isString(r.group)) continue;
    const note: Note = {};
    for (const field of NOTE_FIELDS) if (isString(r[field]) && r[field]) note[field] = r[field] as string;
    notes.set(refKey({ id: r.id, group: r.group }), note);
  }
  return notes;
}

/** A record's words as a row shows them: its unit, its lead, then its tags, each once. */
export const wordsOf = (record: Reference): string[] => [...new Set([record.unit, record.lead, ...record.tags].filter((word): word is string => !!word))];

/**
 * The records a style's card lists, one for each id it lists: an id the study has in two groups shows
 * once (its first record), so "Show all N" and the list it opens agree.
 */
export function listedBy(records: Reference[], card: ShelfCard | undefined): Reference[] {
  const pins = new Set(card?.references?.pins ?? []);
  const seen = new Set<string>();
  return records.filter(record => pins.has(record.id) && !seen.has(record.id) && !!seen.add(record.id));
}

/** The styles whose card lists the record among its references. */
export const stylesFor = (refId: string, cards: ShelfCard[]): ShelfCard[] => cards.filter(card => card.references?.pins?.includes(refId));

/**
 * Up to three styles with the record's unit and its lead (the two of its words that are the shelf's
 * trait words): those sharing more of its tags first, then by name. None when it lacks either word.
 */
export function closestStyles(record: Reference, cards: ShelfCard[]): ShelfCard[] {
  const { unit, lead } = record;
  if (!unit || !lead) return [];
  const shared = (card: ShelfCard) => {
    const words = new Set([...(card.tags ?? []), ...Object.values(card.traits ?? {}).flatMap(listOf)].map(word => word.toLowerCase()));
    return record.tags.filter(tag => words.has(tag)).length;
  };
  return cards
    .filter(card => listOf(card.traits?.unit).includes(unit) && listOf(card.traits?.lead).includes(lead))
    .map(card => ({ card, shared: shared(card) }))
    .sort((a, b) => b.shared - a.shared || a.card.name.localeCompare(b.card.name))
    .slice(0, 3)
    .map(match => match.card);
}

/** How well one word is found in a record: 3 in its id, words or tags, 2 in its group or its notes' "what", 1 in its notes' motion, 0 not found. */
const rankWord = (record: Reference, note: Note | undefined, word: string): number => {
  if ([record.id, record.unit ?? '', record.lead ?? '', ...record.tags].join(' ').toLowerCase().includes(word)) return 3;
  if (groupWords(record.group).toLowerCase().includes(word) || note?.what?.toLowerCase().includes(word)) return 2;
  return note && NOTE_FIELDS.slice(1).some(field => note[field]?.toLowerCase().includes(word)) ? 1 : 0;
};

/**
 * The records a search leaves, best match first (with no search, as listed), cut into words like the
 * styles' search: every word must be found somewhere. The notes, when the study folder is open, are
 * searched too.
 */
export function searchReferences(records: Reference[], q: string | undefined, notes?: Notes): Reference[] {
  const words = (q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return records;
  return records
    .map((record, i) => {
      const note = notes?.get(refKey(record));
      const ranks = words.map(word => rankWord(record, note, word));
      return { record, i, score: ranks.some(rank => rank === 0) ? 0 : ranks.reduce((sum, rank) => sum + rank, 0) };
    })
    .filter(match => match.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(match => match.record);
}

/** What "Ask for this style" copies: the notes' own words only when the person's folder gave them. */
export const askFor = (record: Reference, note?: Note) =>
  `Make a typokinetic style from reference ${record.id} (${note?.what ?? groupWords(record.group)}): build it in a project first, then lift it to the shelf with its card.`;

/** What a study folder the person opened holds: its notes and whether it has sheets, or why it isn't one. */
export type StudyFolder = { ok: true; notes: Notes | null; sheets: boolean; line: string | null } | { ok: false; line: string };

const subdir = async (dir: FileSystemDirectoryHandle, name: string) => dir.getDirectoryHandle(name).catch(() => null);

/**
 * Reads a folder picked as the study folder: notes/all.json (its notes, in memory only) and whether it
 * has sheets/. It needs one of the two; the line says which is missing, or why the notes couldn't be read.
 */
export async function readStudyFolder(dir: FileSystemDirectoryHandle): Promise<StudyFolder> {
  const sheets = !!(await subdir(dir, 'sheets'));
  const notesDir = await subdir(dir, 'notes');
  const file = notesDir && (await notesDir.getFileHandle('all.json').catch(() => null));
  if (!file && !sheets) return { ok: false, line: `"${dir.name}" has no notes/all.json and no sheets folder. Pick the study folder that holds them.` };
  let notes: Notes | null = null;
  let unreadable = false;
  if (file) {
    try {
      notes = readNotes(JSON.parse(await (await file.getFile()).text()));
    } catch {
      unreadable = true;
    }
  }
  const line = unreadable
    ? `notes/all.json in "${dir.name}" couldn't be read, so only ${sheets ? 'the contact sheets show' : 'the list shows'}.`
    : !file
      ? `"${dir.name}" has no notes/all.json, so only the contact sheets show.`
      : !sheets
        ? `"${dir.name}" has no sheets folder, so the contact sheets don't show.`
        : null;
  return { ok: true, notes, sheets, line };
}

/** A record's contact sheet in an opened study folder (sheets/<group>/<id>.jpg), or null when it has none. */
export async function sheetOf(dir: FileSystemDirectoryHandle, record: Reference): Promise<Blob | null> {
  try {
    const file = await (await (await dir.getDirectoryHandle('sheets')).getDirectoryHandle(record.group)).getFileHandle(`${record.id}.jpg`);
    return new Blob([await file.getFile()], { type: 'image/jpeg' });
  } catch {
    return null;
  }
}
