// What the video does with the picture state a type score publishes (score.ts, pictureState): the filter its one
// picture layer draws (TypePicture), and the re-crop the picture's layers take through the cover's shared motion
// (CoverBackdrop's useCoverMotion). Pure, with no JSX, so node tests read them.
import type { CoverMotion } from '../mediamake/CoverBackdrop';
import type { Manifest } from '../kit/manifest.ts';
import { pictureState, scorePicture, type StyleTable } from './score.ts';
import type { PictureState, TypeScore } from './types.ts';

/** Inverted in lightness, its hues kept: the picture turned to the other tone. */
export const INVERT = 'invert(1) hue-rotate(180deg)';

/**
 * The backdrop filter for a state over a picture that is `picture` as it comes: the tone first (inverted when the state
 * wants the other one), then the grade in a fixed order (hue, brightness, contrast, saturate, blur). A value that
 * leaves the picture as it is (1, or 0 for hue and blur) is left out. '' when nothing changes.
 */
export const pictureFilter = (state: PictureState, picture: 'dark' | 'light'): string => {
  const g = state.grade ?? {};
  return [
    state.tone && state.tone !== picture ? INVERT : '',
    g.hue ? `hue-rotate(${g.hue}deg)` : '',
    g.brightness !== undefined && g.brightness !== 1 ? `brightness(${g.brightness})` : '',
    g.contrast !== undefined && g.contrast !== 1 ? `contrast(${g.contrast})` : '',
    g.saturate !== undefined && g.saturate !== 1 ? `saturate(${g.saturate})` : '',
    g.blur ? `blur(${g.blur}px)` : '',
  ]
    .filter(Boolean)
    .join(' ');
};

/**
 * The cover's motion with a re-crop over it: everything the camera shows is scaled by `cut.scale` about the frame point
 * (cut.x × width, cut.y × height), as one more lens after the camera's. Kept in the motion's own form (scale, then
 * shift, about the same origin), so every layer that follows the cover takes it unchanged. No cut: the same motion.
 */
export const cutMotion = (m: CoverMotion, cut: PictureState['cut'], size: { width: number; height: number }): CoverMotion => {
  if (!cut || cut.scale === 1) return m;
  const k = cut.scale;
  const fx = cut.x * size.width;
  const fy = cut.y * size.height;
  return {
    ...m,
    scale: m.scale * k,
    dx: m.dx + ((1 - k) * (fx - m.ox)) / (k * m.scale),
    dy: m.dy + ((1 - k) * (fy - m.oy)) / (k * m.scale),
  };
};

/**
 * The re-crop a type score's styles ask for at song time t (the `cut` of their picture state), over the manifest's
 * lines; `styles` are the ones loaded for the score (null while they load), `fps` the video's. No score, or its styles
 * not loaded yet: undefined, and the cover's motion stays as it is.
 */
export const typeCuts = (
  score: TypeScore | undefined,
  manifest: Manifest,
  styles: StyleTable | null,
  fps = 30,
): ((t: number) => PictureState['cut']) | undefined => {
  if (!score || !styles) return undefined;
  const want = scorePicture(manifest.lyrics, score, manifest, styles, fps);
  return t => pictureState(want(t)).cut;
};
