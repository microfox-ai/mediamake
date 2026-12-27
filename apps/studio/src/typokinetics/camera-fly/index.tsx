// camera-fly: every phrase on a flat plane in one 3D space; a camera faces the phrase being sung square on and flies,
// banks and tumbles to the next, the phrases left behind staying on their planes, fainter with depth, through fine
// dust that streaks while the camera travels. Everything about what is where and when is in plan.ts (and dust.ts);
// this file draws it for the current frame as a three.js scene (stage.tsx): the camera stays at the scene's origin
// and every plane is put where `viewAt` says it stands before the camera, through the lens `lensOf` gives, so a word
// lands on the frame exactly where the plan's boxes say.
import React, { useEffect, useMemo, useRef } from 'react';
import { useRemotionEnvironment, useVideoConfig } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { dustAt } from './dust';
import { DEFAULTS, type Options } from './options';
import { edgeOf, lensOf, plan, resolve, viewAt } from './plan';
import { cameraOf, dustOf, planesOf, Sheets } from './stage';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured or drawn into a texture
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const { isRendering } = useRemotionEnvironment();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  // the camera never moves in the scene (the planes are placed before it): only its lens is set, once for a region and a frame size
  const lens = useMemo(() => (p ? lensOf(p, width, height) : null), [p, width, height]);
  const camera = useMemo(() => (lens ? cameraOf(lens) : null), [lens]);
  // the words' textures, kept while they are in use and let go of after
  const kept = useRef<Sheets | null>(null);
  const sheets = (kept.current ??= new Sheets());
  useEffect(() => {
    sheets.trim();
  });
  useEffect(() => () => sheets.clear(), [sheets]);
  if (!p || !camera) return null;
  const planes = viewAt(p, t);
  const word = colours?.word ?? '#ffffff';
  const accent = colours?.accent ?? o.accent;
  // the dust comes and goes with the phrases: none in a gap of the song
  const motes = dustAt(p, t, Math.min(1, Math.max(0, ...planes.map(plane => plane.strength))));
  // (three.js elements made here, as the frame is drawn: the scene inside the canvas has nothing of its own to work out)
  const dust = dustOf({ motes, colour: word, size: Math.max(1.5, 0.0022 * p.minSide), stamp: t });
  sheets.begin();
  const words = planesOf({ plan: p, planes, t, sheets, family: font.family, weight: o.weight, word, accent });
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {/* the canvas stays through the gaps of the song (an empty one draws nothing): a new one for every phrase would be a new WebGL context each time */}
      <ThreeCanvas
        width={width}
        height={height}
        camera={camera}
        // a still redraws only when something changes; a render draws a frame at a time (ThreeCanvas sees to that)
        frameloop="demand"
        // no tone curve: a white word is white
        flat
        // a preview is drawn at the video's own size; a render at the size it is rendered at
        dpr={isRendering ? undefined : 1}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
        style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}
      >
        {dust}
        {words}
      </ThreeCanvas>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
