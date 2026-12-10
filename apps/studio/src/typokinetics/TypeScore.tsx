// The scene a video uses: splits the song's lines by its type score and lets each style draw its own.
import React, { useMemo } from 'react';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import type { SceneComponent } from '../kit/contract';
import type { FontSet } from '../mediamake/look';
import { TYPOKINETICS } from './index';
import { TYPOKINETIC_IDS } from './list';
import { splitByScore, withHeroEffect } from './sections';
import type { Region, TypeColours, TypeScore as Score } from './types';

export type TypeScore = Score;
export type TypeScoreProps = { score: Score; region?: Region; fonts?: FontSet; colours?: TypeColours };

/** Share of the frame left empty on every side when no region is given. */
const INSET = 0.08;

export const TypeScore: SceneComponent<TypeScoreProps> = ({ score, region, fonts, colours, manifest, section }) => {
  const { width, height } = useVideoConfig();
  const area = region ?? { x: width * INSET, y: height * INSET, width: width * (1 - 2 * INSET), height: height * (1 - 2 * INSET) };
  const parts = useMemo(
    () => splitByScore(manifest.lyrics, manifest.sections, score, TYPOKINETIC_IDS),
    [manifest.lyrics, manifest.sections, score],
  );
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {parts.map(part => {
        const style = TYPOKINETICS[part.id as keyof typeof TYPOKINETICS];
        const { Scene } = style;
        // `heroEffect` names another style whose hero effect this part draws its hero words with
        const options = withHeroEffect({ ...style.defaults, ...part.options }, id => TYPOKINETICS[id as keyof typeof TYPOKINETICS]?.parts?.heroEffect);
        return (
          <Scene
            key={part.key}
            lines={part.lines}
            region={area}
            fonts={fonts}
            colours={colours}
            options={options}
            manifest={manifest}
            section={section}
          />
        );
      })}
    </AbsoluteFill>
  );
};
