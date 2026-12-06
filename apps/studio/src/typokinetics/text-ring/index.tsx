// text-ring: the phrases wrap round a turning shape (a drum, a ring, a ball, a climbing ring or a square path) that turns
// in steps with the song, the phrase being sung on its front. Everything about what is where and when is in plan.ts;
// this file draws `viewAt` for the current frame: one perspective stage centred on the shape, each letter a matrix3d.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, plan, resolve, viewAt } from './plan';
import { cssMatrix } from './shape';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const drawn = viewAt(p, t);
  if (!drawn.length) return null;
  const word = colours?.word ?? '#ffffff';
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <div style={{ position: 'absolute', left: 0, top: 0, width, height, perspective: `${p.g.F}px`, perspectiveOrigin: `${p.cx}px ${p.cy}px` }}>
        {drawn.flatMap(d =>
          d.glyphs.map((gl, i) => (
            <div
              key={`${d.unit.id}-${i}`}
              style={{
                position: 'absolute',
                left: p.cx,
                top: p.cy,
                width: gl.w,
                height: gl.h,
                transformOrigin: '0 0',
                transform: `matrix3d(${cssMatrix(gl.m)
                  .map(v => v.toFixed(5))
                  .join(',')})`,
                // a script the font lacks falls back to the system's font, never to boxes
                fontFamily: `"${font.family}", sans-serif`,
                fontWeight: o.weight,
                fontSize: d.unit.size,
                lineHeight: 1,
                whiteSpace: 'pre',
                color: word,
                opacity: Math.min(1, gl.alpha),
              }}
            >
              {gl.text}
            </div>
          )),
        )}
      </div>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
