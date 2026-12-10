// weight-wave: the line fills the width in big capitals; a bold swell runs through its letters as each word is sung,
// and every letter keeps its place. Everything about what is where and when, and how heavy each letter is at a
// moment, is in plan.ts; this file draws `lettersAt` for the current frame, one span a letter.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, lettersAt, plan, trusted } from './plan';

/** A weight the canvas can ask for: the loaded faces are whole hundreds. */
const hundred = (w: number) =>
  Math.max(100, Math.min(900, Math.round(w / 100) * 100));

const Scene: React.FC<TypokineticProps<Options>> = ({
  lines,
  region,
  colours,
  options,
  manifest,
}) => {
  const optionsKey = JSON.stringify(options);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // every weight of the family: a variable font gives each the same file, so any weight between can be drawn
  const font = loadGoogleFont(o.font);
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            measure: (text, size) =>
              measure(
                text,
                font.family,
                size,
                0,
                false,
                hundred(o.weight.bold),
              ),
            measureThin: (text, size) =>
              measure(
                text,
                font.family,
                size,
                0,
                false,
                hundred(o.weight.thin),
              ),
          })
        : null,
    [
      ready,
      lines,
      region.x,
      region.y,
      region.width,
      region.height,
      o,
      manifest,
      fps,
      font.family,
    ],
  );
  if (!p) return null;
  const letters = lettersAt(p, t);
  if (!letters.length) return null;
  const word = colours?.word ?? '#ffffff';
  const hero = colours?.hero ?? word;
  const { size: share } = o.stripes;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          // stripes are the letters' own fill, so their shadow goes round the drawn letters
          filter: o.stripes.on
            ? `drop-shadow(0 0 ${Math.round(letters[0].size * 0.05)}px rgba(0,0,0,0.55))`
            : undefined,
        }}
      >
        {letters.map((l, i) => {
          // the glyph's own box, centred on its slot; scaleX stretches it to its drawn width
          const inner = l.drawn / l.scaleX;
          const centre = l.left + l.drawn / 2;
          const band = l.size * share;
          // a hero word keeps its colour under stripes: its first band is the hero colour
          const stripeA = l.hero && colours?.hero ? colours.hero : o.stripes.a;
          // the stripes wave from letter to letter and drift with time
          const wobble =
            Math.sin(centre / (l.size * 0.9) + t * 3) * band * 0.6 +
            t * band * 1.2;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: centre - inner / 2,
                top: l.top,
                width: inner,
                height: l.size,
                fontFamily: `"${font.family}", sans-serif`,
                fontSize: l.size,
                lineHeight: 1,
                fontWeight: hundred(l.weight),
                fontVariationSettings: `'wght' ${l.weight.toFixed(1)}`,
                textAlign: 'center',
                whiteSpace: 'pre',
                opacity: l.opacity,
                transformOrigin: `${l.cx - (centre - inner / 2)}px ${l.cy - l.top}px`,
                transform: l.scale === 1 ? undefined : `scale(${l.scale})`,
              }}
            >
              <span
                style={{
                  display: 'inline-block',
                  transform: `scaleX(${l.scaleX}) skewX(${-l.skew}deg)`,
                  transformOrigin: '50% 50%',
                  ...(o.stripes.on
                    ? {
                        color: 'transparent',
                        backgroundImage: `repeating-linear-gradient(180deg, ${stripeA} 0px, ${stripeA} ${band}px, ${o.stripes.b} ${band}px, ${o.stripes.b} ${2 * band}px)`,
                        backgroundPosition: `0px ${-l.top + wobble}px`,
                        backgroundSize: `100% ${2 * band}px`,
                        backgroundRepeat: 'repeat',
                        WebkitBackgroundClip: 'text',
                        backgroundClip: 'text',
                      }
                    : {
                        color: l.hero ? hero : word,
                        textShadow: `0 0 ${Math.round(l.size * 0.06)}px rgba(0,0,0,0.5)`,
                      }),
                }}
              >
                {l.ch}
              </span>
            </div>
          );
        })}
      </div>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
