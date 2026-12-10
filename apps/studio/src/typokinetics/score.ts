// What a type score's styles tell the video, worked out over the whole song: which styles it needs, their hits and
// the picture they want. Pure, with no JSX: the loaded styles are passed in (loadStyles or useStyles gives them), so
// node tests can give their own.
import type { LyricLine, Manifest } from '../kit/manifest.ts';
import { TYPOKINETIC_IDS } from './list.ts';
import { inWindow, partRuns, splitByScore, type ScorePart } from './sections.ts';
import type { Hit, PictureState, PictureWant, Typokinetic, TypeScore } from './types.ts';

/** What this file needs of each style. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type StyleTable = Record<string, Pick<Typokinetic<any>, 'defaults' | 'hits' | 'picture' | 'behind'>>;

/** A want as a state: a tone alone becomes `{ tone }`, null (the picture as it is) `{}`. */
export const pictureState = (want: PictureWant): PictureState => (want === null ? {} : typeof want === 'string' ? { tone: want } : want);

const TONES = new Set(['light', 'dark', null]);
const STATE_KEYS = new Set(['tone', 'grade', 'flash', 'cut']);
const GRADE_KEYS = new Set(['brightness', 'contrast', 'saturate', 'hue', 'blur']);
const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown, from = -Infinity, to = Infinity) => typeof x === 'number' && Number.isFinite(x) && x >= from && x <= to;

/**
 * Whether a style's answer is a want the video can apply: a tone ('light', 'dark', null), or a state with only the
 * known fields, every number finite, a cut's scale at least 1 and its x and y from 0 to 1, a flash from 0 to 1,
 * brightness, contrast, saturate and blur not below 0.
 */
export const isPictureWant = (x: unknown): x is PictureWant => {
  if (x === null || typeof x === 'string') return TONES.has(x as never);
  if (!isObject(x) || Object.keys(x).some(k => !STATE_KEYS.has(k))) return false;
  if ('tone' in x && x.tone !== undefined && !TONES.has(x.tone as never)) return false;
  if (x.flash !== undefined && !num(x.flash, 0, 1)) return false;
  if (x.cut !== undefined) {
    const c = x.cut;
    if (!isObject(c) || Object.keys(c).some(k => !['scale', 'x', 'y'].includes(k))) return false;
    if (!num(c.scale, 1) || !num(c.x, 0, 1) || !num(c.y, 0, 1)) return false;
  }
  if (x.grade !== undefined) {
    const g = x.grade;
    if (!isObject(g) || Object.keys(g).some(k => !GRADE_KEYS.has(k))) return false;
    for (const k of ['brightness', 'contrast', 'saturate', 'blur']) if (g[k] !== undefined && !num(g[k], 0)) return false;
    if (g.hue !== undefined && !num(g.hue)) return false;
  }
  return true;
};

/**
 * Every style a score can reach, sorted: the ones it names (an id the shelf lacks too, so loading it names it), a
 * `heroEffect` style one of them draws its hero words with, and, when lines are given, a line's `metadata.type` that
 * names a style on the shelf (splitByScore gives that line to that style).
 */
export const styleIds = (score: TypeScore, lines: LyricLine[] = [], shelf: readonly string[] = TYPOKINETIC_IDS): string[] => {
  const ids = new Set<string>();
  for (const ref of Object.values(score)) {
    if (!ref) continue;
    const [id, options] = typeof ref === 'string' ? [ref, undefined] : ref;
    ids.add(id);
    const hero = options?.heroEffect;
    if (typeof hero === 'string' && shelf.includes(hero)) ids.add(hero);
  }
  for (const line of lines) {
    const type = line.metadata?.type;
    if (typeof type === 'string' && shelf.includes(type)) ids.add(type);
  }
  return [...ids].sort();
};

/**
 * Every part's hits from the given lines, merged in time order; a style with no `hits` gives none. `styles` must be
 * the ones loaded for `styleIds(score, lines)`: a line's own `metadata.type` goes to its style only when that style
 * is among them.
 */
export const scoreHits = (lines: LyricLine[], score: TypeScore, manifest: Manifest, styles: StyleTable): Hit[] =>
  splitByScore(lines, manifest.sections, score, Object.keys(styles))
    .flatMap(part => {
      const style = styles[part.id];
      return style.hits?.(part.lines, { ...style.defaults, ...part.options }, manifest) ?? [];
    })
    .sort((a, b) => a.t - b.t);

/** Two parts' lines closer than this keep a picture wish between them: the picture does not go back to itself for the gap. */
export const PICTURE_HOLD = 0.5;

/**
 * The picture the score wants at song time t. Each part's style answers over its own stretches of the song: a run
 * of its lines in a row, from the first one's start to the last one's end, and never outside the part's windows
 * (sections.ts, partWindows: the time in which the part draws). Where the next part's line starts under 0.5 s after
 * the run's last line ends, the run's style answers on to the end of its window and the next part's style from there,
 * so two parts that ask for the same picture do not show the picture as it is for the gap between two lines. Outside
 * every stretch, or in a stretch whose style has no `picture`, null (the picture as it is). `styles` must be the ones
 * loaded for `styleIds(score, lines)`: a line's own `metadata.type` goes to its style only when that style is among
 * them. `fps` is the video's (the windows change one frame and 0.2 s before a line).
 */
export const scorePicture = (lines: LyricLine[], score: TypeScore, manifest: Manifest, styles: StyleTable, fps = 30): ((t: number) => PictureWant) => {
  const parts = splitByScore(lines, manifest.sections, score, Object.keys(styles));
  const wants = parts.map(part => styles[part.id].picture?.(part.lines, part.options, manifest) ?? null);
  if (!wants.some(Boolean)) return () => null;
  const runs = partRuns(parts, lines, fps);
  const stretches = runs.map((run, i) => {
    const before = runs[i - 1];
    const after = runs[i + 1];
    return {
      part: run.part,
      from: before && run.start - before.end < PICTURE_HOLD ? run.from : Math.max(run.from, run.start),
      to: after && after.start - run.end < PICTURE_HOLD ? run.to : Math.min(run.to, run.end),
    };
  });
  return t => {
    const stretch = stretches.find(s => inWindow(s, t));
    return stretch ? (wants[stretch.part]?.(t) ?? null) : null;
  };
};

/** Whether a style the score reaches over these lines says what picture it wants (so the video needs a layer for it). */
export const scoreWantsPicture = (score: TypeScore, lines: LyricLine[], styles: StyleTable): boolean =>
  styleIds(score, lines, Object.keys(styles)).some(id => !!styles[id]?.picture);

/** Whether a style asks to be drawn behind the picture's subject, with these merged options. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const asksBehind = (style: Pick<Typokinetic<any>, 'behind'> | undefined, options: unknown): boolean =>
  typeof style?.behind === 'function' ? !!style.behind(options) : !!style?.behind;

/**
 * The parts a TypeScore layer draws: with `layer` 'behind', only those whose style asks to be behind the subject; with
 * 'front', only the others; with no layer, every part.
 */
export const layerParts = <P extends Pick<ScorePart, 'id' | 'options'>>(parts: P[], styles: StyleTable, layer?: 'front' | 'behind'): P[] =>
  layer === undefined
    ? parts
    : parts.filter(part => asksBehind(styles[part.id], { ...styles[part.id]?.defaults, ...part.options }) === (layer === 'behind'));

/**
 * Whether a style the score reaches over these lines asks to be behind the subject: each style the score names, with
 * the options it names it with, and a line's own `metadata.type`, with its defaults. A video may skip its behind layer
 * when none does.
 */
export const scoreWantsBehind = (score: TypeScore, lines: LyricLine[], styles: StyleTable): boolean => {
  const uses: [string, Record<string, unknown>][] = Object.values(score).flatMap(ref =>
    ref ? [typeof ref === 'string' ? [ref, {}] : [ref[0], ref[1] ?? {}]] : [],
  ) as [string, Record<string, unknown>][];
  for (const line of lines) {
    const type = line.metadata?.type;
    if (typeof type === 'string' && Object.hasOwn(styles, type)) uses.push([type, {}]);
  }
  return uses.some(([id, options]) => asksBehind(styles[id], { ...styles[id]?.defaults, ...options }));
};
