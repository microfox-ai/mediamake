/**
 * Timed lines, as the page plays them: a style's own sample lines, the page's sample verse, or words a
 * person typed (timed evenly, since there is no song under them).
 */
import type { LyricManifest } from '../remotion-editor/types';

export type Word = { text: string; start: number; end: number };

export type Line = {
  id: string;
  text: string;
  start: number;
  end: number;
  words: Word[];
  metadata?: Record<string, unknown>;
};

/** Typed words are played at most this many lines, each at most this many words. */
export const MOST_LINES = 12;
export const MOST_WORDS = 20;

/** Silence before the first word, and between two lines (seconds). */
const LEAD = 0.3;
const GAP = 0.45;
/** A word lasts this long, plus a little for each letter, up to a cap. */
const WORD = 0.3;
const LETTER = 0.025;
const LONGEST = 0.7;

/** Typed text → timed lines: a line a row of the text, its words one after another at a speaking pace. */
export const linesFromText = (text: string): Line[] => {
  const rows = text
    .split(/\r?\n/)
    .map(row => row.trim().split(/\s+/).filter(Boolean).slice(0, MOST_WORDS))
    .filter(row => row.length)
    .slice(0, MOST_LINES);
  let t = LEAD;
  return rows.map((row, n) => {
    const words = row.map(word => {
      const start = t;
      t += Math.min(LONGEST, WORD + LETTER * word.length);
      return { text: word, start, end: t };
    });
    t += GAP;
    return { id: `w-${n}`, text: row.join(' '), start: words[0].start, end: words[words.length - 1].end, words };
  });
};

/** The verse the layouts and the font mixes show when no words were typed. */
export const SAMPLE_TEXT = ['Hold the line', 'We rise when the morning comes', 'Louder now', 'Every word lands right where it belongs'].join('\n');

export const SAMPLE_LINES: Line[] = linesFromText(SAMPLE_TEXT);

/** Where the last line ends (0 for none). */
export const lastEnd = (lines: readonly { end: number }[]): number => lines.reduce((most, line) => (line.end > most ? line.end : most), 0);

/** A manifest the kit accepts, with no beats and no sections. */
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
