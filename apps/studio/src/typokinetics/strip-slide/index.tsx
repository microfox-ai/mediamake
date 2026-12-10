// strip-slide: words cut into strips that slide together from opposite sides until they read, hold a hair apart, and
// slide apart again (or are pushed out through the same cuts by the next words). Everything about what is where and
// when is in plan.ts; this file draws `poseAt` for the current frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, FONTS, optionsOf, type Options } from './options';
import { coloursOf, edgeOf, plan, poseAt, trusted } from './plan';

/** A soft dark shadow that keeps the words apart from a busy picture; it is not a box behind them. */
const SHADOW = '0 0.02em 0.05em rgba(0,0,0,0.5), 0 0 0.22em rgba(0,0,0,0.3)';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const weight = FONTS[o.font];
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, weight],
  );
  if (!p) return null;
  const strips = poseAt(p, t);
  if (!strips.length) return null;
  const c = coloursOf(o, colours);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {strips.map(s => {
        const colour = s.role === 'key' ? c.key : c.word;
        return (
          // the strip's window stays still; the copy of the word inside it slides, so the cut stays where it is
          <div
            key={`${s.unit}-${s.word}-${s.piece}-${s.strip}`}
            style={{ position: 'absolute', left: s.window.x, top: s.window.y, width: s.window.w, height: s.window.h, overflow: 'hidden', opacity: s.opacity }}
          >
            <div
              style={{
                position: 'absolute',
                left: s.x + s.dx - s.window.x,
                top: s.y + s.dy - s.window.y,
                width: s.w,
                height: s.size,
                // a script the font lacks falls back to the system's font, never to boxes
                fontFamily: `"${font.family}", "Arial Narrow", sans-serif`,
                fontWeight: weight,
                fontSize: s.size,
                lineHeight: 1,
                whiteSpace: 'pre',
                // centred on its measured box, so a face drawn a hair wider than measured spills evenly on both sides
                display: 'flex',
                justifyContent: 'center',
                color: s.outline ? 'transparent' : colour,
                WebkitTextStroke: s.outline ? `${(s.size * 0.028).toFixed(2)}px ${colour}` : undefined,
                textShadow: SHADOW,
              }}
            >
              {s.text}
            </div>
          </div>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
