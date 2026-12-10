// The picture under a type score, turned to what its styles want (scorePicture): one layer over every layer of the
// picture and under the lyrics filters all that is behind it, so the blends below are worked out first and the whole
// picture turns as one. A paper state wants a light picture and an ink state a dark one; a state may also grade the
// picture and flash it (pictureFilter). A re-crop (`cut`) is not done here: the picture's own layers take it through
// the cover's motion. A score whose styles say nothing about the picture draws nothing here.
import React, { useMemo } from 'react';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import type { SceneComponent } from '../kit/contract';
import { useSongTime } from '../kit/hooks';
import { pictureFilter } from './picture';
import { pictureState, scorePicture, styleIds } from './score';
import type { TypeScore as Score } from './types';
import { useStyles } from './useStyles';

export type TypePictureProps = {
  score: Score;
  /** What the picture is as it comes. Default 'dark'. */
  picture?: 'dark' | 'light';
};

export const TypePicture: SceneComponent<TypePictureProps> = ({ score, picture = 'dark', manifest }) => {
  const ids = useMemo(() => styleIds(score, manifest.lyrics), [score, manifest.lyrics]);
  const styles = useStyles(ids);
  const { fps } = useVideoConfig();
  const want = useMemo(() => (styles ? scorePicture(manifest.lyrics, score, manifest, styles, fps) : null), [manifest, score, styles, fps]);
  const t = useSongTime();
  const state = pictureState(want?.(t) ?? null);
  const filter = pictureFilter(state, picture);
  const flash = Math.min(1, Math.max(0, state.flash ?? 0));
  if (!filter && !flash) return null;
  return (
    <AbsoluteFill style={{ backdropFilter: filter || undefined, WebkitBackdropFilter: filter || undefined, pointerEvents: 'none' }}>
      {flash > 0 && <AbsoluteFill style={{ backgroundColor: '#ffffff', opacity: flash }} />}
    </AbsoluteFill>
  );
};
