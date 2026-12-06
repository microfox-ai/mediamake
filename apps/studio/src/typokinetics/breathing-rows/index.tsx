// breathing-rows: the line as stacked rows fitted to the width, breathing narrow and heavy to wide and hairline while
// it holds. Everything about what is where and when, and how wide and heavy each word is at a moment, is in plan.ts;
// this file draws `wordsAt` for the current frame: each word in its weight, stretched or squeezed to its drawn width.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, plan, trusted, wordsAt } from './plan';

/** A weight the canvas can measure: the loaded faces are whole hundreds. */
const hundred = (w: number) => Math.max(100, Math.min(900, Math.round(w / 100) * 100));

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // every weight of the family: one variable file draws any weight between
  const font = loadGoogleFont(o.font);
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, hundred(o.weight.bold)) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const words = wordsAt(p, t);
  if (!words.length) return null;
  const word = colours?.word ?? '#ffffff';
  const hero = colours?.hero ?? word;
  // a word's natural width at a weight between two loaded hundreds, measured at 100 px
  const naturalAt = (text: string, weight: number) => {
    const a = Math.max(100, Math.min(900, Math.floor(weight / 100) * 100));
    const b = Math.min(900, a + 100);
    const k = Math.max(0, Math.min(1, (weight - a) / 100));
    const wa = measure(text, font.family, 100, 0, false, a);
    const wb = b === a ? wa : measure(text, font.family, 100, 0, false, b);
    return wa + (wb - wa) * k;
  };
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {words.map((w, i) => {
        const natural = (naturalAt(w.text, w.weight) * w.size) / 100;
        const scaleX = natural > 0 ? w.w / natural : 1;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: w.x,
              top: w.y,
              width: w.w,
              height: w.h,
              opacity: w.opacity,
            }}
          >
            <span
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                display: 'inline-block',
                // a script the font lacks falls back to the system's font, never to boxes
                fontFamily: `"${font.family}", sans-serif`,
                fontSize: w.size,
                lineHeight: `${w.h}px`,
                fontWeight: hundred(w.weight),
                fontVariationSettings: `'wght' ${w.weight.toFixed(1)}`,
                whiteSpace: 'pre',
                color: w.key && !w.copy ? hero : word,
                textShadow: `0 0 ${Math.max(1, Math.round(w.size * 0.05))}px rgba(0,0,0,0.45)`,
                transform: `scaleX(${scaleX})`,
                transformOrigin: '0 50%',
              }}
            >
              {w.text}
            </span>
          </div>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
