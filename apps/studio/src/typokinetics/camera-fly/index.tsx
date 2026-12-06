// camera-fly: every phrase on a flat plane in one 3D space; a camera faces the phrase being sung square on and flies,
// banks and tumbles to the next, the phrases left behind staying on their planes, fainter. Everything about what is
// where and when is in plan.ts; this file draws `viewAt` for the current frame with CSS 3D transforms: one perspective
// stage centred on the region, each plane a matrix3d of the camera's view.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, plan, resolve, viewAt } from './plan';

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
  const planes = viewAt(p, t);
  if (!planes.length) return null;
  const word = colours?.word ?? '#ffffff';
  const accent = colours?.accent ?? o.accent;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <div style={{ position: 'absolute', left: 0, top: 0, width, height, perspective: `${p.F}px`, perspectiveOrigin: `${p.cx}px ${p.cy}px` }}>
        {/* the oldest first, so the current phrase lies on top */}
        {[...planes].reverse().map(plane => {
          const words = plane.words.filter(w => w.alpha > 0.003);
          if (!words.length) return null;
          return (
            <div
              key={plane.unit.id}
              style={{
                position: 'absolute',
                left: p.cx,
                top: p.cy,
                width: 0,
                height: 0,
                transformOrigin: '0 0',
                transform: `matrix3d(${plane.matrix.map(v => v.toFixed(6)).join(',')})`,
              }}
            >
              {words.map((w, i) => (
                <div
                  key={i}
                  style={{
                    position: 'absolute',
                    left: w.piece.u + w.du,
                    top: w.piece.v,
                    width: w.piece.w + 2,
                    height: w.piece.size,
                    // a script the font lacks falls back to the system's font, never to boxes
                    fontFamily: `"${font.family}", sans-serif`,
                    fontWeight: o.weight,
                    fontSize: w.piece.size,
                    lineHeight: 1,
                    whiteSpace: 'pre',
                    color: w.piece.hero && plane.unit.accent ? accent : word,
                    opacity: Math.min(1, w.alpha),
                    textShadow: '0 0.04em 0.16em rgba(0,0,0,0.45)',
                  }}
                >
                  {w.piece.text}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
