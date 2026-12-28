/**
 * A Cloud Library song's words as lines for the page's "Your words": from its transcript (the timed
 * words the Library's read gives, as a list or a whole file) or from its lyrics as written. Text only:
 * the page plays typed lines at a steady pace, so a transcript's times are used to find its lines and
 * then left behind. Pure, so it is tested without the Library.
 */
import { MOST_LINES, MOST_WORDS } from './lines';

/** Past this much text a transcript is not read on the page. */
export const MAX_TRANSCRIPT_TEXT = 5_000_000;
/** With no line marks, a new line starts at a pause this long (seconds) or after this many words. */
const PAUSE = 0.5;
const WORDS_A_LINE = 8;
/** At most this many lines of a song are listed to pick from. */
export const MOST_SONG_LINES = 600;

export const TOO_LARGE = "This song's transcript is too large to read here.";
export const NOT_A_TRANSCRIPT = "This song's transcript isn't one the page can read.";
export const NO_WORDS = "This song's transcript has no words.";

type Sung = { text: string; start: number | null; end: number | null; stanza?: number; line?: number };

const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** One line's text as it is shown: spaces gathered, nothing at its ends. */
const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The words of what the Library read: a list, or a file with its words under `words` (or a tool's own nesting). Null when it has none. */
const wordsIn = (raw: unknown): unknown[] | null => {
  if (Array.isArray(raw)) return raw;
  const doc = raw as { words?: unknown; transcripts?: { words?: unknown }[]; transcript?: { words?: unknown } } | null;
  const found = doc?.words ?? doc?.transcripts?.[0]?.words ?? doc?.transcript?.words;
  return Array.isArray(found) ? found : null;
};

/**
 * A transcript's text → its lines of text. By its own stanza and line marks when it has them; with none,
 * a new line at a pause of half a second or after eight words. Anything that isn't a sung word (a
 * spacing, an audio event) is left out. It is another person's file: what isn't timed words is one plain
 * sentence, and nothing of it is shown.
 */
export const linesFromTranscriptText = (text: string): { lines: string[] } | { problem: string } => {
  if (text.length > MAX_TRANSCRIPT_TEXT) return { problem: TOO_LARGE };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { problem: NOT_A_TRANSCRIPT };
  }
  const listed = wordsIn(raw);
  if (!listed) return { problem: NOT_A_TRANSCRIPT };
  const words: Sung[] = [];
  for (const one of listed) {
    if (!one || typeof one !== 'object') continue;
    const word = one as { text?: unknown; word?: unknown; type?: unknown; start?: unknown; end?: unknown; stanza?: unknown; line?: unknown };
    if ((word.type ?? 'word') !== 'word') continue;
    const said = tidy(typeof word.text === 'string' ? word.text : typeof word.word === 'string' ? word.word : '');
    if (!said) continue;
    words.push({ text: said, start: number(word.start), end: number(word.end), stanza: number(word.stanza) ?? undefined, line: number(word.line) ?? undefined });
  }
  if (!words.length) return { problem: NO_WORDS };
  const marked = words.some(word => word.stanza !== undefined || word.line !== undefined);
  const rows: Sung[][] = [];
  let key = '';
  for (const word of words) {
    const last = rows[rows.length - 1];
    if (marked) {
      const at = `${word.stanza ?? 0}.${word.line ?? 0}`;
      if (!last || at !== key) rows.push([word]);
      else last.push(word);
      key = at;
      continue;
    }
    const before = last?.[last.length - 1];
    const paused = before && before.end !== null && word.start !== null && word.start - before.end >= PAUSE;
    if (!last || last.length >= WORDS_A_LINE || paused) rows.push([word]);
    else last.push(word);
  }
  return { lines: rows.map(row => row.map(word => word.text).join(' ')).slice(0, MOST_SONG_LINES) };
};

/** The names a part of a song goes by. */
const PART = '(?:verse|chorus|pre[- ]?chorus|post[- ]?chorus|final chorus|bridge|intro|outro|hook|refrain|interlude|breakdown|drop|instrumental|coda|build(?:[- ]?up)?|rap|solo|spoken|ad[- ]?libs?|pallavi|anupallavi|charanam)';
/** What may follow a part's name in a label: its number, "x2", "repeat". */
const COUNT = '(?:\\s*(?:\\d+|[ivx]{1,4}|[x×]\\s?\\d+|repeat|again))';
/**
 * A row that only names a part of the song: "(Verse 2: soft)", "## Outro", "Bridge:", "Chorus x2", or a
 * part's name alone when it is never a lyric by itself ("Chorus", "Intro"; not "Drop" or "Hook", which a
 * song may sing). A sung row that starts with such a word ("Chorus of angels") stays.
 */
const SECTION = new RegExp(
  [
    `^\\(\\s*${PART}\\b[^)]*\\)$`,
    `^#{1,6}\\s*${PART}\\b.*$`,
    `^${PART}${COUNT}*\\s*:$`,
    `^${PART}${COUNT}+$`,
    '^(?:verse|chorus|pre[- ]?chorus|post[- ]?chorus|final chorus|bridge|intro|outro|refrain|interlude|instrumental|breakdown|coda|pallavi|anupallavi|charanam)$',
  ].join('|'),
  'i',
);
/** A row that is all inside one pair of square brackets: a label, a cue, a note to the singer. */
const BRACKETED = /^\[[^\]]*\]$/;
/** A time at the start of a row: "[00:12.34]", "(1:02)", "00:12 -", "1:02:03 " (an LRC file, a subtitle). */
const TIME_FIRST = /^(?:[[(]\s*)?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?(?:\s*[\])])?\s*(?:[-–—>|:]+\s*)?/;

/** Lyrics as written → their lines of text: no part labels, no times, no empty rows. */
export const linesFromLyrics = (text: string): string[] => {
  const lines: string[] = [];
  for (const row of text.slice(0, MAX_TRANSCRIPT_TEXT).split(/\r?\n/)) {
    let line = tidy(row);
    // every time a row starts with (an LRC row may carry several)
    for (let cut = line.replace(TIME_FIRST, ''); cut !== line; cut = line.replace(TIME_FIRST, '')) line = tidy(cut);
    if (!line || BRACKETED.test(line) || SECTION.test(line)) continue;
    lines.push(line);
    if (lines.length >= MOST_SONG_LINES) break;
  }
  return lines;
};

/** The lines the page would play from a start: which ones (`from` up to, not with, `to`) and their text as it goes into "Your words". */
export type Picked = { from: number; to: number; lines: string[] };

/**
 * The lines from `start` on that fit "Your words": at most twelve lines of at most twenty words, and no
 * more text than the field holds (`mostText` characters, line breaks counted), so no line is cut in
 * half by the field. A start past the end is the last line; a first line longer than the field is cut
 * to it.
 */
export const windowOf = (lines: string[], start: number, mostText = 600): Picked => {
  if (!lines.length) return { from: 0, to: 0, lines: [] };
  const from = Math.max(0, Math.min(Math.floor(Number.isFinite(start) ? start : 0), lines.length - 1));
  const taken: string[] = [];
  let used = 0;
  for (let i = from; i < lines.length && taken.length < MOST_LINES; i++) {
    const line = lines[i].split(' ').slice(0, MOST_WORDS).join(' ');
    const cost = line.length + (taken.length ? 1 : 0);
    if (used + cost > mostText) {
      if (!taken.length) taken.push(line.slice(0, mostText).trimEnd());
      break;
    }
    taken.push(line);
    used += cost;
  }
  return { from, to: from + taken.length, lines: taken };
};

/** The picked lines as the text of "Your words": a line a row. */
export const wordsText = (picked: Pick<Picked, 'lines'>): string => picked.lines.join('\n');
