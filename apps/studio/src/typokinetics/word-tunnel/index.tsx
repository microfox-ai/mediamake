// word-tunnel: the words being sung on four walls of a tunnel that run from the region's edges to a window at its
// centre, big at the edge and small toward the window, and one flat copy of them in the window to read. Everything
// about what is where and when is in plan.ts; this file draws `poseAt` for the current frame: each wall row's word a
// matrix3d of the tunnel's one-point perspective, the copy to read upright.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, LOCAL, matrix3d, plan, poseAt, trusted } from './plan';

/** The walls' colour when the video gives no accent: a deep red, a tone down from the white copy to read. */
export const OWN_WALL = '#e0402e';
/** The key words' colour when the video gives no hero colour: a warm gold. */
export const OWN_KEY = '#ffc531';
/** The walls are drawn at this strength, a tone down from the copy to read. */
export const WALL_TONE = 0.72;
const FONT = 'Anton';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(FONT, { weight: '400' });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, 400) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const pieces = poseAt(p, t);
  if (!pieces.length) return null;
  const word = colours?.word ?? '#ffffff';
  const wall = colours?.accent ?? OWN_WALL;
  const key = colours?.hero ?? OWN_KEY;
  // a script the font lacks falls back to the system's font, never to boxes
  const family = `"${font.family}", sans-serif`;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {pieces.map(d =>
        d.kind === 'wall' ? (
          <div
            key={`${d.unit}-${d.wall}-${d.slot}-${d.word}-${d.copy}`}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: d.w,
              height: LOCAL,
              transformOrigin: '0 0',
              transform: `matrix3d(${matrix3d(d.h)
                .map(v => v.toFixed(8))
                .join(',')})`,
              fontFamily: family,
              fontSize: LOCAL,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: d.key ? key : wall,
              opacity: WALL_TONE * d.alpha,
            }}
          >
            {d.text}
          </div>
        ) : (
          <div
            key={`${d.unit}-read-${d.word}`}
            style={{
              position: 'absolute',
              left: d.box.x,
              top: d.box.y,
              width: d.box.w + 2,
              height: d.box.h,
              fontFamily: family,
              fontSize: d.size * d.scale,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: d.key ? key : word,
              opacity: d.opacity,
              // a dark edge under the letters holds them on a light picture as well as a dark one
              WebkitTextStroke: `${(0.07 * d.size * d.scale).toFixed(2)}px rgba(0,0,0,0.9)`,
              paintOrder: 'stroke fill',
              textShadow: '0 0 0.12em rgba(0,0,0,0.55)',
            }}
          >
            {d.text}
          </div>
        ),
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
