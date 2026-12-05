// The typokinetics shelf: styles of lyric motion, and the scene that plays them by a type score.
import type { Manifest } from '../kit/manifest';
import cometStreak from './comet-streak';
import kinetic from './kinetic';
import type { TypokineticId } from './list';
import { TYPOKINETIC_IDS } from './list';
import rumble from './rumble';
import { splitByScore } from './sections';
import type { Hit, Typokinetic, TypeScore as Score } from './types';

export * from './types';
export * from './list';
export * from './sections';
export { TypeScore, type TypeScoreProps } from './TypeScore';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TYPOKINETICS: Record<TypokineticId, Typokinetic<any>> = { kinetic, 'comet-streak': cometStreak, rumble };

/** Every part's moments the type can react to, merged in time order; a style with no `hits` gives none. */
export const scoreHits = (manifest: Manifest, score: Score): Hit[] =>
  splitByScore(manifest.lyrics, manifest.sections, score, TYPOKINETIC_IDS)
    .flatMap(part => {
      const style = TYPOKINETICS[part.id as TypokineticId];
      return style.hits?.(part.lines, { ...style.defaults, ...part.options }, manifest) ?? [];
    })
    .sort((a, b) => a.t - b.t);
