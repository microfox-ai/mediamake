// The typokinetics shelf: styles of lyric motion, and the scene that plays them by a type score.
import type { LyricLine, Manifest } from '../kit/manifest';
import cometStreak from './comet-streak';
import kinetic from './kinetic';
import type { TypokineticId } from './list';
import rumble from './rumble';
import { hitsOf, pictureOf, scoreWantsPicture } from './score';
import type { Hit, PictureWant, Typokinetic, TypeScore as Score } from './types';

export * from './types';
export * from './list';
export * from './sections';
export { TypeScore, type TypeScoreProps } from './TypeScore';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TYPOKINETICS: Record<TypokineticId, Typokinetic<any>> = { kinetic, 'comet-streak': cometStreak, rumble };

/** Every part's moments the type can react to, merged in time order; a style with no `hits` gives none. */
export const scoreHits = (manifest: Manifest, score: Score): Hit[] => hitsOf(manifest, score, TYPOKINETICS);

/** The picture the score's styles want at song time t: 'light', 'dark', or null for the picture as it is. */
export const scorePicture = (lines: LyricLine[], score: Score, manifest: Manifest): ((t: number) => PictureWant) =>
  pictureOf(lines, score, manifest, TYPOKINETICS);

/** Whether a style the score names says what picture it wants. */
export const scoreHasPicture = (score: Score): boolean => scoreWantsPicture(score, TYPOKINETICS);
