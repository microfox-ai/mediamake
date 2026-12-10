// picture-cuts: a plain word (or a few) a cut, while the picture behind changes with each one: re-cropped, re-graded and
// (as an option) flashed, so each cut reads as a new shot. The style draws only its words; the picture's shots come
// from `picture` (pictureOf), worked out from the same timeline as the words. Everything about what is where and when
// is in plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, liveAt, pictureOf, plan, resolve } from './plan';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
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
  const live = liveAt(p, t);
  if (!live.length) return null;
  const word = o.colour || colours?.word || '#ffffff';
  const accent = colours?.accent || o.hero.colour;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ unit, pose }) => {
        const mx = unit.block.x + unit.block.w / 2;
        const my = unit.block.y + unit.block.h / 2;
        return (
          <div
            key={unit.id}
            style={{ position: 'absolute', inset: 0, opacity: pose.opacity, transform: `scale(${pose.scale})`, transformOrigin: `${mx}px ${my}px` }}
          >
            {unit.placed.map((w, i) => (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left: w.x,
                  top: w.y,
                  // a script the font lacks falls back to the system's font, never to boxes
                  fontFamily: `"${font.family}", sans-serif`,
                  fontWeight: o.weight,
                  fontSize: w.size,
                  letterSpacing: `${o.tracking}em`,
                  lineHeight: 1,
                  whiteSpace: 'pre',
                  color: w.hero && unit.heroColour ? accent : word,
                  // a tight dark edge and shadow in the word's own drawing, so it reads on any framing of the picture
                  WebkitTextStroke: `${Math.max(1, w.size * 0.035)}px rgba(0,0,0,0.55)`,
                  paintOrder: 'stroke fill',
                  textShadow: `0 0 ${w.size * 0.05}px rgba(0,0,0,0.8), 0 ${w.size * 0.03}px ${w.size * 0.14}px rgba(0,0,0,0.55)`,
                }}
              >
                {w.text}
              </div>
            ))}
          </div>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS, picture: pictureOf } satisfies Typokinetic<Options>;
