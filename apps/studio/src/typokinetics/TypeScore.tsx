// The scene a video uses: splits the song's lines by its type score and lets each style draw its own. Only the styles
// the score reaches are loaded; the scene draws nothing until they are (the render waits for them).
import React, { useMemo } from 'react';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import type { SceneComponent } from '../kit/contract';
import { coverStill, type CoverBackdropProps } from '../mediamake/CoverBackdrop';
import type { FontSet } from '../mediamake/look';
import { TYPOKINETIC_IDS } from './list';
import { layerParts, styleIds } from './score';
import { splitByScore, withHeroEffect } from './sections';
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
   * Which parts this layer draws: 'behind' only those whose style asks to be behind the picture's subject (the layer
   * goes under the subject), 'front' only the others. Default: every part.
   */
  layer?: 'front' | 'behind';
};

/** Share of the frame left empty on every side when no region is given. */
const INSET = 0.08;

export const TypeScore: SceneComponent<TypeScoreProps> = ({ score, region, fonts, colours, cover, layer, manifest, section }) => {
  const { width, height } = useVideoConfig();
  const area = region ?? { x: width * INSET, y: height * INSET, width: width * (1 - 2 * INSET), height: height * (1 - 2 * INSET) };
  const parts = useMemo(
    () => splitByScore(manifest.lyrics, manifest.sections, score, TYPOKINETIC_IDS),
    [manifest.lyrics, manifest.sections, score],
  );
  const ids = useMemo(() => styleIds(score, manifest.lyrics), [score, manifest.lyrics]);
  const styles = useStyles(ids);
  const artwork = useMemo(() => {
    const src = coverStill(cover ?? {}, manifest);
    return src ? { src } : undefined;
  }, [cover, manifest]);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {styles &&
        layerParts(parts, styles, layer).map(part => {
          const style = styles[part.id];
          const { Scene } = style;
          // `heroEffect` names another style whose hero effect this part draws its hero words with
          const options = withHeroEffect({ ...style.defaults, ...part.options }, id => styles[id]?.parts?.heroEffect);
          return (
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
        })}
    </AbsoluteFill>
  );
};
