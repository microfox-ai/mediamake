// What a type score's styles tell the video, worked out over the whole song: their hits and the picture they want.
// Pure, with no JSX: the styles are passed in (index.ts passes the shelf's), so node tests can give their own.
import type { LyricLine, Manifest } from '../kit/manifest.ts';
import { splitByScore } from './sections.ts';
import type { Hit, PictureWant, Typokinetic, TypeScore } from './types.ts';

/** What this file needs of each style. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type StyleTable = Record<string, Pick<Typokinetic<any>, 'defaults' | 'hits' | 'picture'>>;

/** Every part's hits, merged in time order; a style with no `hits` gives none. */
export const hitsOf = (manifest: Manifest, score: TypeScore, styles: StyleTable): Hit[] =>
  splitByScore(manifest.lyrics, manifest.sections, score, Object.keys(styles))
    .flatMap(part => {
      const style = styles[part.id];
      return style.hits?.(part.lines, { ...style.defaults, ...part.options }, manifest) ?? [];
    })
    .sort((a, b) => a.t - b.t);

/**
 * The picture the score wants at song time t. Each part's style answers over its own stretches of the song: a run
 * of its lines in a row, from the first one's start to the last one's end. Outside every stretch, or in a stretch
 * whose style has no `picture`, null (the picture as it is).
 */
export const pictureOf = (lines: LyricLine[], score: TypeScore, manifest: Manifest, styles: StyleTable): ((t: number) => PictureWant) => {
  const parts = splitByScore(lines, manifest.sections, score, Object.keys(styles));
  const wants = parts.map(part => styles[part.id].picture?.(part.lines, part.options, manifest) ?? null);
  if (!wants.some(Boolean)) return () => null;
  const partOf = new Map<LyricLine, number>();
  parts.forEach((part, i) => part.lines.forEach(l => partOf.set(l, i)));
  const runs: { from: number; to: number; part: number }[] = [];
  for (const line of [...lines].sort((a, b) => a.start - b.start)) {
    const part = partOf.get(line)!;
    const last = runs[runs.length - 1];
    if (last && last.part === part) last.to = Math.max(last.to, line.end);
    else runs.push({ from: line.start, to: line.end, part });
  }
  return t => {
    const run = runs.find(r => r.from <= t && t < r.to);
    return run ? (wants[run.part]?.(t) ?? null) : null;
  };
};

/** Whether any style the score names says what picture it wants (so the video needs a layer for it). */
export const scoreWantsPicture = (score: TypeScore, styles: StyleTable): boolean =>
  Object.values(score).some(ref => ref && !!styles[typeof ref === 'string' ? ref : ref[0]]?.picture);
