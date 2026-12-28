// strike-impact: the hero word's effect. A sung clause is set as running text, small in a leaning face, with its hero
// words big in a metal face on the same baseline. A running word fades in as it is sung; a hero word slams in at its
// own place, from bigger than it is and faster into the landing, squashes, settles, and flashes on the hit. Everything
// about what is where and when is in plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { BIG_MARK, checked, edgeOf, hitsOf, plan, posesAt } from './plan';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default, a number is kept in range
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => checked(optionsOf(options)), [optionsKey]);
  // the fonts load once per page; the render waits for them before anything is measured
  const smallFont = loadGoogleFont(o.fonts.small, { weight: '400' });
  const bigFont = loadGoogleFont(o.fonts.big, { weight: '400' });
  const fontsDone = useMemo(() => Promise.all([smallFont.ready, bigFont.ready]), [smallFont, bigFont]);
  const ready = useFontsReady(fontsDone);
  const { fps, width, height } = useVideoConfig();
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
            // a text led by the mark is measured in the hero face (plan.ts adds the tracking itself)
            measure: (text, size) => (text.startsWith(BIG_MARK) ? measure(text.slice(BIG_MARK.length), bigFont.family, size) : measure(text, smallFont.family, size)),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, smallFont.family, bigFont.family],
  );
  if (!p) return null;
  const poses = posesAt(p, t);
  if (!poses.length) return null;
  const colour = o.colour || colours?.word || '#ffffff';
  const heroColour = o.hero || colour;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        {poses.map(({ word, screen, opacity, scale, blur, flash }, i) => {
          const cx = word.x + word.w / 2;
          const cy = word.y + word.h / 2;
          // a script the font lacks falls back to the system's font, never to boxes
          const face: React.SVGProps<SVGTextElement> = {
            x: word.x,
            // the box is the capitals': its bottom is the baseline
            y: word.y + word.h,
            fontFamily: `"${word.big ? bigFont.family : smallFont.family}", sans-serif`,
            fontSize: word.size,
            style: { letterSpacing: `${word.tracking}em`, whiteSpace: 'pre' },
          };
          return (
            <g
              key={`${screen.id}-${i}`}
              opacity={opacity}
              transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${scale.toFixed(4)}) translate(${(-cx).toFixed(1)} ${(-cy).toFixed(1)})`}
              style={{ filter: blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : undefined }}
            >
              {/* a soft dark shade, so white words read on a bright picture: never a box */}
              {o.shade > 0 && (
                <text {...face} y={word.y + word.h + 0.03 * word.size} fill="#000" opacity={0.75 * o.shade} style={{ ...face.style, filter: `blur(${(0.1 * word.size).toFixed(1)}px)` }}>
                  {word.text}
                </text>
              )}
              {o.shade > 0 && (
                <text {...face} fill="#000" opacity={0.45 * o.shade} style={{ ...face.style, filter: `blur(${(0.3 * word.size).toFixed(1)}px)` }}>
                  {word.text}
                </text>
              )}
              <text
                {...face}
                fill={word.big ? heroColour : colour}
                style={{
                  ...face.style,
                  filter:
                    o.glow > 0 || flash > 0
                      ? `drop-shadow(0 0 ${(0.04 * word.size).toFixed(1)}px rgba(255,255,255,${(0.9 * o.glow).toFixed(2)})) drop-shadow(0 0 ${((0.16 + 0.14 * flash) * word.size).toFixed(1)}px rgba(255,255,255,${Math.min(1, 0.45 * o.glow + 0.5 * flash).toFixed(2)}))`
                      : undefined,
                }}
              >
                {word.text}
              </text>
            </g>
          );
        })}
      </svg>
    </RegionClip>
  );
};

export default {
  Scene,
  defaults: DEFAULTS,
  // every hero word's landing: a video may shake its picture or punch its camera on them
  hits: (lines, options, manifest) => hitsOf(lines, options, manifest),
} satisfies Typokinetic<Options>;
