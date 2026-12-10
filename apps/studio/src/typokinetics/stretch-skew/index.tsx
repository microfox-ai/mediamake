// stretch-skew: a held stack of width-fitted rows that is pulled about in short hits (stretch, squash, shear, tilt,
// flip, slice, a swap of two rows) and snaps back to a neat block. Everything about what is where and when is in
// plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, plan, rowsAt, screensAt, trusted } from './plan';

/** How far the page's eye is from the rows when one turns in depth, in sizes of the row. */
const EYE = 6;

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = screensAt(p, t);
  if (!live.length) return null;
  // a script the font lacks falls back to the system's font, never to boxes
  const family = `"${font.family}", "Arial Black", sans-serif`;
  const colour = colours?.word ?? '#ffffff';
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(screen =>
        rowsAt(p, screen, t).map(({ index, row, placed }) => {
          const { pose } = placed;
          const slice = Math.abs(pose.slice) > 0.01;
          const face: React.CSSProperties = {
            position: 'absolute',
            left: 0,
            top: 0,
            width: row.w,
            height: row.h,
            textAlign: 'center',
            fontFamily: family,
            fontWeight: o.weight,
            fontSize: row.size,
            lineHeight: `${row.h}px`,
            whiteSpace: 'pre',
            color: colour,
          };
          return (
            <div
              key={`${screen.id}-${index}`}
              style={{
                position: 'absolute',
                left: row.x,
                top: row.y,
                width: row.w,
                height: row.h,
                transformOrigin: '50% 50%',
                transform: `translate(${pose.dx.toFixed(2)}px, ${pose.dy.toFixed(2)}px) perspective(${(row.size * EYE).toFixed(0)}px) rotateX(${pose.rot.toFixed(2)}deg) skewX(${(-pose.skew).toFixed(2)}deg) scale(${pose.sx.toFixed(4)}, ${pose.sy.toFixed(4)})`,
              }}
            >
              {slice ? (
                <>
                  <div style={{ ...face, clipPath: 'inset(0 0 50% 0)', transform: `translateX(${pose.slice.toFixed(2)}px)` }}>{row.text}</div>
                  <div style={{ ...face, clipPath: 'inset(50% 0 0 0)', transform: `translateX(${(-pose.slice).toFixed(2)}px)` }}>{row.text}</div>
                </>
              ) : (
                <div style={face}>{row.text}</div>
              )}
            </div>
          );
        }),
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
