// The picture under a type score, turned to what its styles want (scorePicture): one layer over every layer of the
// picture and under the lyrics inverts all that is behind it, so the blends below are worked out first and the whole
// picture turns as one. A paper state wants a light picture and an ink state a dark one.
import React, { useMemo } from 'react';
import { AbsoluteFill } from 'remotion';
import type { SceneComponent } from '../kit/contract';
import { useSongTime } from '../kit/hooks';
import { scorePicture } from './index';
import type { TypeScore as Score } from './types';

export type TypePictureProps = {
  score: Score;
  /** What the picture is as it comes. Default 'dark'. */
  picture?: 'dark' | 'light';
};

/** Inverted in lightness, its hues kept. */
const INVERT = 'invert(1) hue-rotate(180deg)';

export const TypePicture: SceneComponent<TypePictureProps> = ({ score, picture = 'dark', manifest }) => {
  const want = useMemo(() => scorePicture(manifest.lyrics, score, manifest), [manifest, score]);
  const t = useSongTime();
  const w = want(t);
  if (w === null || w === picture) return null;
  return <AbsoluteFill style={{ backdropFilter: INVERT, WebkitBackdropFilter: INVERT, pointerEvents: 'none' }} />;
};
