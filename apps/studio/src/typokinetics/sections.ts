// Which style draws which lyric line: a type score names a style per section label.
import type { LyricLine, Section } from '../kit/manifest.ts';
import type { Card } from './card.ts';
import type { StyleRef, TypeScore } from './types.ts';

/** 'chorus-2' → 'chorus', 'Verse' → 'verse'. */
export const baseLabel = (label: string): string => label.trim().toLowerCase().replace(/-\d+$/, '');

/** The line's own section word, else the manifest section it starts in, else null. */
export const sectionOf = (line: LyricLine, sections: Section[]): string | null => {
  const own = line.metadata?.section;
  if (typeof own === 'string' && own.trim() !== '') return baseLabel(own);
  const found = sections.find(s => s.from <= line.start && line.start < s.to);
  return found ? baseLabel(found.label) : null;
};

export type ScorePart = { key: string; id: string; options: Record<string, unknown>; lines: LyricLine[] };

/** JSON with object keys sorted, so the same options in any order give the same text. */
const stableJson = (value: unknown): string =>
  JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v);

const refParts = (ref: StyleRef): { id: string; options: Record<string, unknown> } =>
  typeof ref === 'string' ? { id: ref, options: {} } : { id: ref[0], options: ref[1] ?? {} };

/** Splits the lines into one part per style (and options), parts ordered by their first line. */
export const splitByScore = (lines: LyricLine[], sections: Section[], score: TypeScore, ids: readonly string[]): ScorePart[] => {
  if (!score.default) throw new Error('A type score needs a default style');
  const check = (id: string) => {
    if (!ids.includes(id)) throw new Error(`No typokinetic "${id}" on the shelf. There are: ${ids.join(', ')}`);
  };
  for (const ref of Object.values(score)) if (ref) check(refParts(ref).id);

  const parts = new Map<string, ScorePart>();
  for (const line of lines) {
    const type = line.metadata?.type;
    let chosen: { id: string; options: Record<string, unknown> };
    if (typeof type === 'string' && ids.includes(type)) chosen = { id: type, options: {} };
    else {
      const section = sectionOf(line, sections);
      chosen = refParts((section !== null ? score[section] : undefined) ?? score.default);
    }
    check(chosen.id);
    const key = Object.keys(chosen.options).length === 0 ? chosen.id : `${chosen.id}:${stableJson(chosen.options)}`;
    const part = parts.get(key) ?? { key, id: chosen.id, options: chosen.options, lines: [] };
    part.lines.push(line);
    parts.set(key, part);
  }
  return [...parts.values()];
};

/**
 * How far ahead of its line a part may start to draw (the lateness latitude of a unit, either way). A part's time ends
 * this long and one frame before the next line of another part.
 */
export const PART_LEAD = 0.2;

/**
 * A stretch of the song that belongs to one part: `part` is its place in `parts`; it may draw from `from` to `to` (not
 * at `to`); `start` and `end` are the first start and the last end of its lines in the stretch.
 */
export type PartRun = { part: number; from: number; to: number; start: number; end: number };
export type PartWindow = { from: number; to: number };

/**
 * The song cut into stretches, one a run of lines in a row that belong to one part, in song order. Where the part
 * changes, the stretch before closes 0.2 s and one frame before the other part's line starts, and that part's stretch
 * opens there: the stretches tile the song, the first from the start of time and the last to its end, with no overlap
 * and no gap. `lyrics` are every line of the song; a line no part holds is passed over. Of lines of two parts that start
 * together, the later one in the list has the time. A score with one part has one stretch, the whole song.
 */
export const partRuns = (parts: Pick<ScorePart, 'lines'>[], lyrics: LyricLine[], fps: number): PartRun[] => {
  const partOfLine = new Map<LyricLine, number>();
  parts.forEach((part, i) => part.lines.forEach(l => partOfLine.set(l, i)));
  const margin = PART_LEAD + 1 / fps;
  const runs: PartRun[] = [];
  for (const line of lyrics.filter(l => partOfLine.has(l)).sort((a, b) => a.start - b.start)) {
    const part = partOfLine.get(line)!;
    const last = runs[runs.length - 1];
    if (last && last.part === part) {
      last.end = Math.max(last.end, line.end);
      continue;
    }
    // a change never goes back before the one before it (two lines of two parts that start together)
    const from = last ? Math.max(last.from, line.start - margin) : -Infinity;
    if (last) last.to = from;
    runs.push({ part, from, to: Infinity, start: line.start, end: line.end });
  }
  // a part whose line starts with another part's has no time of its own there; its neighbours close up
  const kept: PartRun[] = [];
  for (const run of runs) {
    if (!(run.to > run.from)) continue;
    const before = kept[kept.length - 1];
    if (before && before.part === run.part) {
      before.to = run.to;
      before.end = Math.max(before.end, run.end);
    } else kept.push(run);
  }
  return kept;
};

/**
 * For each part of a score (in the order of `parts`), the stretches of the song in which it may draw: its windows.
 * A window closes 0.2 s and one frame before the next line of any other part, and that part's window opens there, so
 * two parts never draw at the same time, and a part's own lines in a row share one window. A score with one part has
 * one window, the whole song.
 */
export const partWindows = (parts: Pick<ScorePart, 'lines'>[], lyrics: LyricLine[], fps: number): PartWindow[][] => {
  const windows: PartWindow[][] = parts.map(() => []);
  for (const run of partRuns(parts, lyrics, fps)) windows[run.part].push({ from: run.from, to: run.to });
  return windows;
};

/**
 * Whether song time t is inside the window: from its opening up to, not at, its close. A frame's time that is the
 * change's own, to a millionth of a second, belongs to the window that opens.
 */
export const inWindow = (w: PartWindow, t: number): boolean => w.from - 1e-6 <= t && t < w.to - 1e-6;
/** Whether song time t is inside one of the windows. */
export const inWindows = (windows: PartWindow[], t: number): boolean => windows.some(w => inWindow(w, t));

/** Whether the style's card lists that part (a piece another style may draw with). */
export const partOf = (id: string, kind: 'heroEffect', cards: Card[]): boolean =>
  !!cards.find(c => c.id === id)?.parts?.includes(kind);

/**
 * The options with `heroEffect` (a style id) turned into that style's hero effect, as `heroEffectPart`.
 * `find` gives a style's heroEffect part by id. No `heroEffect`, or an empty one, leaves the options as they are.
 */
export const withHeroEffect = <P>(options: Record<string, unknown>, find: (id: string) => P | undefined): Record<string, unknown> => {
  const id = options.heroEffect;
  if (typeof id !== 'string' || id === '') return options;
  const part = find(id);
  if (!part) throw new Error(`The typokinetic "${id}" has no heroEffect part`);
  return { ...options, heroEffectPart: part };
};
