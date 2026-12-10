import type { TranscriptFile } from '@/lib/transcript-cleaner/types';
import { linesOf, wordsOf } from '@/lib/transcript-cleaner/transcript';
import type { LyricManifest } from '@/lib/remotion-editor/types';
import { parseTranscript } from './pick';
import type { ShelfCard } from './shelf';

export type Line = {
  id: string;
  text: string;
  start: number;
  end: number;
  words: { text: string; start: number; end: number }[];
  metadata?: Record<string, unknown>;
};

export type Picked =
  | { kind: 'sample'; styleId: string }
  | { kind: 'project'; slug: string }
  | { kind: 'file'; name: string } // <name>.transcript.json with its audio beside it
  | { kind: 'library'; space: string; ref: string }; // a Cloud Library song: its space and <collection>/<entry>

/** With no marks, a new line starts at a pause this long (seconds) or after this many words. */
const PAUSE = 0.5;
const MOST_WORDS = 8;

/** A Transcript Cleaner file → lines: by its stanza and line marks; with none, a new line at a pause of 0.5 s or after 8 words. */
export const linesFromTranscript = (doc: TranscriptFile): Line[] => {
  const words = wordsOf(doc);
  if (!words.length) return [];
  const marked = words.some(w => w.stanza !== undefined || w.line !== undefined);
  const groups: { text: string; start: number; end: number }[][] = marked
    ? linesOf(words, doc).map(l => l.words)
    : words.reduce<{ text: string; start: number; end: number }[][]>((out, w) => {
        const last = out[out.length - 1];
        if (!last || last.length >= MOST_WORDS || w.start - last[last.length - 1].end >= PAUSE) out.push([w]);
        else last.push(w);
        return out;
      }, []);
  return groups
    .map(g => g.map(w => ({ text: w.text, start: w.start, end: w.end })))
    .sort((a, b) => a[0].start - b[0].start)
    .map((g, n) => ({ id: `t-${n}`, text: g.map(w => w.text).join(' '), start: g[0].start, end: g[g.length - 1].end, words: g }));
};

/** Past this much text a Library song's transcript is not read on the page. */
export const MAX_TRANSCRIPT_TEXT = 5_000_000;

/**
 * A Cloud Library song's transcript, as the Library's read gives it: the words list (a read cut by time
 * gives the list alone) or the whole file. It is another person's file: anything that isn't timed words
 * is one plain sentence, and nothing of it lands.
 */
export const linesFromLibraryText = (text: string): { lines: Line[] } | { problem: string } => {
  if (text.length > MAX_TRANSCRIPT_TEXT) return { problem: "This song's transcript is too large to play here." };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  const words = Array.isArray(raw) ? raw : (raw as { words?: unknown } | null)?.words;
  if (Array.isArray(words) && !words.length) return { problem: "This song's transcript has no words." };
  const doc = Array.isArray(words) ? parseTranscript(JSON.stringify({ words })) : null;
  if (!doc) return { problem: "This song's transcript isn't one the page can read." };
  const lines = linesFromTranscript(doc);
  return lines.length ? { lines } : { problem: "This song's transcript has no words." };
};

/** A manifest the kit accepts, with no beats and no sections. */
/** Where the last line ends (at least `from`): a loop, so a very long transcript can't overflow the call stack as a spread would. */
export const lastEnd = (lines: readonly { end: number }[], from = 0): number => lines.reduce((most, line) => (line.end > most ? line.end : most), from);

export const bareManifest = (i: { slug: string; title: string; lines: Line[]; duration: number; audio: string }): LyricManifest => ({
  version: 1,
  slug: i.slug,
  title: i.title,
  preparedAt: new Date().toISOString(),
  audio: { src: i.audio, duration: i.duration },
  lyrics: i.lines,
  sections: [],
  beats: { bpm: null, list: [] },
  energy: { rate: 1, values: [] },
  assets: {},
});

const SCRIPTS: [string, RegExp][] = [
  ['latin', /\p{Script=Latin}/u],
  ['telugu', /\p{Script=Telugu}/u],
  ['devanagari', /\p{Script=Devanagari}/u],
  ['japanese', /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u],
  ['korean', /\p{Script=Hangul}/u],
  ['arabic', /\p{Script=Arabic}/u],
  ['cyrillic', /\p{Script=Cyrillic}/u],
];

/** The scripts the lines are written in, by Unicode block, in a fixed order. */
export const scriptsOf = (lines: Pick<Line, 'text'>[]): string[] => {
  const text = lines.map(l => l.text).join('\n');
  return SCRIPTS.filter(([, re]) => re.test(text)).map(([name]) => name);
};

/** A card covers the scripts when it has every one of them. */
export const covers = (card: ShelfCard, scripts: string[]): boolean => scripts.every(s => card.scripts.includes(s));

/** The styles that cover the scripts first, then the others, each part in its own order. */
export const coveringFirst = <C extends ShelfCard>(cards: C[], scripts: string[]): C[] => {
  if (!scripts.length) return cards;
  const yes = cards.filter(c => covers(c, scripts));
  return yes.length === cards.length ? cards : [...yes, ...cards.filter(c => !covers(c, scripts))];
};

/** The manifest's own sections, in song order. */
export const sectionStarts = (m: LyricManifest): { label: string; from: number }[] =>
  [...m.sections].sort((a, b) => a.from - b.from).map(s => ({ label: s.label, from: s.from }));
