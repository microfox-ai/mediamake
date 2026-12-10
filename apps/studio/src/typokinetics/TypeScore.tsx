// The scene a video uses: splits the song's lines by its type score and lets each style draw its own. Only the styles
// the score reaches are loaded; the scene draws nothing until they are (the render waits for them). With more than one
// part, a part shows only inside its windows of the song (sections.ts, partWindows), so two styles never draw at once.
import React, { useMemo } from 'react';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import type { SceneComponent } from '../kit/contract';
import { useSongTime } from '../kit/hooks';
import type { Manifest } from '../kit/manifest';
import { coverStill, type CoverBackdropProps } from '../mediamake/CoverBackdrop';
import type { FontSet } from '../mediamake/look';
import { subjectStill, type SubjectProps } from '../mediamake/Subject';
import type { Artwork } from './artwork';
import { TYPOKINETIC_IDS } from './list';
import { layerParts, styleIds } from './score';
import { inWindows, partWindows, splitByScore, withHeroEffect } from './sections';
import type { Region, TypeColours, TypeScore as Score } from './types';
import { useStyles } from './useStyles';

export type TypeScore = Score;
export type TypeScoreProps = {
  score: Score;
  region?: Region;
  fonts?: FontSet;
  colours?: TypeColours;
  /** The video's cover settings: the styles get its picture as `artwork` (with none, the project's first image). */
  cover?: CoverBackdropProps;
  /**
   * The video's cut-out subject, as its Subject layer gets it (lookLayers passes the look's): its still goes over the
   * cover's in `artwork` (`over`), so a style drawing the artwork shows the subject, not the empty plate.
   */
  subject?: SubjectProps;
  /**
   * Which parts this layer draws: 'behind' only those whose style asks to be behind the picture's subject (the layer
   * goes under the subject), 'front' only the others. Default: every part.
   */
  layer?: 'front' | 'behind';
};

/**
 * The artwork the styles get: the cover's still as `src` (`coverStill`: its first stage, else its image, else the first
 * picture in input/), and with a subject, her cut-out's still as `over` when it lies frame-aligned over it
 * (`subjectStill`). Undefined when the cover is a clip or there is no picture. With no subject, `{ src }` as before.
 */
export const typeArtwork = (cover: CoverBackdropProps | undefined, subject: SubjectProps | undefined, manifest: Manifest): Artwork | undefined => {
  const src = coverStill(cover ?? {}, manifest);
  if (!src) return undefined;
  const over = subject && subjectStill(subject, cover ?? {}, manifest);
  return over ? { src, over } : { src };
};

/** Share of the frame left empty on every side when no region is given. */
const INSET = 0.08;

export const TypeScore: SceneComponent<TypeScoreProps> = ({ score, region, fonts, colours, cover, subject, layer, manifest, section }) => {
  const { width, height, fps } = useVideoConfig();
  const t = useSongTime();
  const area = region ?? { x: width * INSET, y: height * INSET, width: width * (1 - 2 * INSET), height: height * (1 - 2 * INSET) };
  const parts = useMemo(
    () => splitByScore(manifest.lyrics, manifest.sections, score, TYPOKINETIC_IDS),
    [manifest.lyrics, manifest.sections, score],
  );
  // each part's windows, by its key: worked out over every part, whichever of them this layer draws
  const windows = useMemo(() => {
    const all = partWindows(parts, manifest.lyrics, fps);
    return new Map(parts.map((part, i) => [part.key, all[i]]));
  }, [parts, manifest.lyrics, fps]);
  const ids = useMemo(() => styleIds(score, manifest.lyrics), [score, manifest.lyrics]);
  const styles = useStyles(ids);
  const artwork = useMemo(() => typeArtwork(cover, subject, manifest), [cover, subject, manifest]);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {styles &&
        layerParts(parts, styles, layer).map(part => {
          const style = styles[part.id];
          const { Scene } = style;
          // `heroEffect` names another style whose hero effect this part draws its hero words with
          const options = withHeroEffect({ ...style.defaults, ...part.options }, id => styles[id]?.parts?.heroEffect);
          const scene = (
            <Scene
              key={part.key}
              lines={part.lines}
              region={area}
              fonts={fonts}
              colours={colours}
              options={options}
              artwork={artwork}
              manifest={manifest}
              section={section}
            />
          );
          // a score with one part draws as it always did; with more, a part stays mounted (its fonts and measures
          // are kept) and is hidden outside its windows, from the frame alone
          if (parts.length === 1) return scene;
          return (
            <AbsoluteFill key={part.key} style={inWindows(windows.get(part.key) ?? [], t) ? undefined : { visibility: 'hidden' }}>
              {scene}
            </AbsoluteFill>
          );
        })}
    </AbsoluteFill>
  );
};
