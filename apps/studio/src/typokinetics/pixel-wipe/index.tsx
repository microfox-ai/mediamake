// pixel-wipe: one word at a time, in the middle of the region. A grid of coloured square cells closes over the word,
// the word changes under it, and the cells clear away to uncover the next one. The cells take their colours from a
// palette. Everything about what is where and when is in plan.ts; this file draws that for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { cellPaths, edgeOf, liveAt, paletteOf, plan, resolve } from './plan';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, o.tracking, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  const palette = useMemo(() => paletteOf(o, colours), [o, colours]);
  if (!p) return null;
  const { word, clip, cells } = liveAt(p, t);
  if (!word && !cells.length) return null;
  const ink = colours?.word ?? '#ffffff';
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {word && (
        <div style={{ position: 'absolute', inset: 0, clipPath: clip ? `path(evenodd, "${clip}")` : undefined }}>
          <div
            style={{
              position: 'absolute',
              left: word.x,
              top: word.y,
              width: word.w + 2,
              height: word.size,
              // a script the font lacks falls back to the system's font, never to boxes
              fontFamily: `"${font.family}", sans-serif`,
              fontWeight: o.weight,
              fontSize: word.size,
              letterSpacing: `${o.tracking}em`,
              lineHeight: 1,
              whiteSpace: 'pre',
              // a marked word takes the video's hero colour, when it gives one
              color: word.hero ? (colours?.hero ?? ink) : ink,
              textShadow: '0 0.03em 0.14em rgba(0,0,0,0.45)',
            }}
          >
            {word.text}
          </div>
        </div>
      )}
      {cells.length > 0 && (
        <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          {cellPaths(cells, palette).map(({ colour, d }) => (
            <path key={colour} d={d} fill={colour} />
          ))}
        </svg>
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
