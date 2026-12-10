// The preview project: any score of the shelf over one picture, in the layers of a video made from a look. The Lyric
// Maker page compiles this file in the browser and plays it, so the page and a video run the same scene code. A video
// never imports it. Each layer is named by PREVIEW_LAYERS, so the page can change a layer's props (score, region) live.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { defineProject, layer, type ProjectDefinition, type SceneComponent } from '../kit/contract';
import { CoverBackdrop, type CoverBackdropProps } from '../mediamake/CoverBackdrop';
import { Subject, type SubjectProps } from '../mediamake/Subject';
import { TYPOKINETIC_IDS } from './list';
import { styleIds } from './score';
import { baseLabel, partWindows, sectionOf, splitByScore } from './sections';
import { TypePicture } from './TypePicture';
import { TypeScore } from './TypeScore';
import type { Region, TypeScore as Score } from './types';

export type PreviewInput = {
  id: string;
  width: number;
  height: number;
  fps: number;
  /** The artwork; none → a plain backdrop. */
  cover?: CoverBackdropProps;
  /** The cut-out, when the artwork is a clean plate. */
  subject?: SubjectProps;
  /** What the artwork (or the plain backdrop) is as it comes. */
  picture: 'dark' | 'light';
  region?: Region;
  score: Score;
  /** Sample lines have no song: the project plays silent. */
  audio?: false;
};

/** The layers' names, bottom to top. */
export const PREVIEW_LAYERS = {
  backdrop: 'backdrop',
  behind: 'type-behind',
  subject: 'subject',
  picture: 'type-picture',
  type: 'type',
} as const;

/** The plain backdrops' colours, when there is no artwork. */
const PLAIN = { dark: '#0b0b0d', light: '#f4f1ea' } as const;

/** A frame filled with one colour: the backdrop when there is no artwork. */
const PlainBackdrop: SceneComponent<{ colour: string }> = ({ colour }) => <AbsoluteFill style={{ backgroundColor: colour }} />;

export const previewProject = ({ id, width, height, fps, cover: given, subject, picture, region, score, audio }: PreviewInput): ProjectDefinition => {
  // as in a video made from a look, the cover carries the score, so a re-crop its styles ask for moves the cover and
  // her together; the same object goes everywhere the cover goes
  const cover = given && { ...given, typeScore: score };
  return defineProject({
    id,
    width,
    height,
    fps,
    ...(audio === false && { audio: false }),
    layers: [
      cover
        ? layer({ scene: CoverBackdrop, at: 'all', props: cover, name: PREVIEW_LAYERS.backdrop })
        : layer({ scene: PlainBackdrop, at: 'all', props: { colour: PLAIN[picture] }, name: PREVIEW_LAYERS.backdrop }),
      ...(subject
        ? [
            layer({ scene: TypeScore, at: 'all', props: { score, region, cover, subject, layer: 'behind' }, name: PREVIEW_LAYERS.behind }),
            // she follows the cover's motion, as in a video made from a look
            layer({ scene: Subject, at: 'all', props: { ...subject, cover }, name: PREVIEW_LAYERS.subject }),
          ]
        : []),
      layer({ scene: TypePicture, at: 'all', props: { score, picture }, name: PREVIEW_LAYERS.picture }),
      layer({
        scene: TypeScore,
        at: 'all',
        props: { score, region, cover, subject, ...(subject && { layer: 'front' as const }) },
        name: PREVIEW_LAYERS.type,
      }),
    ],
  });
};

/** What the page needs of the shelf, from the same compiled code the video runs. */
export const shelf: {
  styleIds: typeof styleIds;
  splitByScore: typeof splitByScore;
  partWindows: typeof partWindows;
  baseLabel: typeof baseLabel;
  sectionOf: typeof sectionOf;
  TYPOKINETIC_IDS: typeof TYPOKINETIC_IDS;
} = { styleIds, splitByScore, partWindows, baseLabel, sectionOf, TYPOKINETIC_IDS };
