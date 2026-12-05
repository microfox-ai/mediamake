// Which composition each line gets, and whether the picture under it is light or dark. Worked out from the lines
// alone (no measuring), so the same song always gives the same video, and the picture hook can ask without a page.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { hash, rng } from '../random.ts';
import { sectionOf } from '../sections.ts';
import { COMPOSITIONS, type CompositionName, type Options } from './options.ts';

/** How likely each composition is, before the line's length and section have their say. */
const WEIGHT: Record<CompositionName, number> = { centred: 0.9, stack: 1.2, swoosh: 1.2, tiled: 1, ring: 0.9, scatter: 1, giant: 1.2, letters: 0.9 };

/** Whether a composition suits a line of n words and c letters. */
const SUITS: Record<CompositionName, (n: number, c: number) => boolean> = {
  centred: () => true,
  stack: n => n >= 2 && n <= 10,
  swoosh: (n, c) => n <= 6 && c <= 36,
  tiled: (n, c) => n <= 3 && c <= 16,
  ring: (n, c) => n <= 3 && c <= 18,
  scatter: n => n <= 8,
  giant: n => n <= 5,
  letters: (n, c) => n <= 3 && c <= 16,
};

/** The loud ones lean to choruses and chants, the quiet ones to verses. */
const LOUD: CompositionName[] = ['tiled', 'ring', 'giant', 'scatter'];
const LOUD_SECTION = /chorus|hook|drop|chant|refrain/;
const QUIET_SECTION = /verse|bridge|intro|outro|pre/;

const isName = (s: string): s is CompositionName => (COMPOSITIONS as readonly string[]).includes(s);

/** The set to draw from: 'all', or names with commas (a list of names works too). Unknown names are left out; none known gives all. */
export const setOf = (compositions: unknown): CompositionName[] => {
  const names = Array.isArray(compositions) ? compositions.map(String) : typeof compositions === 'string' ? compositions.split(/[,\s]+/) : [];
  const known = names.map(s => s.trim().toLowerCase()).filter(isName);
  return known.length ? COMPOSITIONS.filter(c => known.includes(c)) : [...COMPOSITIONS];
};

/** The line's text as a key: lower case letters and digits, for spotting a repeated line. */
const keyOf = (text: string) => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

export type Pick = { comp: CompositionName; tone: 'dark' | 'light' };

/**
 * A composition and a tone for each line, in the order given. `only` (a known name) gives every line that one. Else
 * each line draws from the set, weighted by its length and section (as `choose` allows), a line that repeats an
 * earlier one takes the earlier one's composition, and no line has the composition of the line before it (when the
 * set has more than one). The draw is seeded from the line's text. With `flip`, the tone mostly turns over from line
 * to line; without it every line is dark (the picture as it is).
 */
export const choose = (lines: LyricLine[], o: Options, manifest: Manifest): Pick[] => {
  const only = typeof o.only === 'string' && isName(o.only.trim().toLowerCase()) ? (o.only.trim().toLowerCase() as CompositionName) : null;
  const set = setOf(o.compositions);
  const seen = new Map<string, CompositionName>();
  const picks: Pick[] = [];
  let prev: CompositionName | null = null;
  let tone: 'dark' | 'light' = 'light';
  for (const line of lines) {
    const rand = rng(hash(`${line.text}|${prev ?? ''}`));
    const words = line.text.split(/\s+/).filter(Boolean);
    const n = words.length;
    const c = [...words.join(' ')].length;
    let comp: CompositionName;
    const again = o.choose.repeats ? seen.get(keyOf(line.text)) : undefined;
    if (only) comp = only;
    else if (again && (again !== prev || set.length === 1)) comp = again;
    else {
      const section = o.choose.sections ? sectionOf(line, manifest.sections ?? []) : null;
      const pool = set.filter(s => s !== prev || set.length === 1);
      const suited = o.choose.length ? pool.filter(s => SUITS[s](n, c)) : pool;
      const from = suited.length ? suited : pool.length ? pool : set;
      const weight = (s: CompositionName) =>
        WEIGHT[s] * (section && LOUD_SECTION.test(section) ? (LOUD.includes(s) ? 1.8 : 1) : section && QUIET_SECTION.test(section) ? (LOUD.includes(s) ? 1 : 1.6) : 1);
      const total = from.reduce((a, s) => a + weight(s), 0);
      let r = rand() * total;
      comp = from[from.length - 1];
      for (const s of from) {
        r -= weight(s);
        if (r < 0) {
          comp = s;
          break;
        }
      }
    }
    if (!seen.has(keyOf(line.text))) seen.set(keyOf(line.text), comp);
    // the frame turns over between most lines; now and then two in a row share it
    tone = o.flip ? (picks.length === 0 || rand() < 0.75 ? (tone === 'dark' ? 'light' : 'dark') : tone) : 'dark';
    picks.push({ comp, tone });
    prev = comp;
  }
  return picks;
};
