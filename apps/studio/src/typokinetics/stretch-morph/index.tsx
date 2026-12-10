// stretch-morph: one word fills the region at a time, tall and condensed. Between words the letters stretch and fade
// into clean bands and ovals across the region, which shrink back onto the next word; the inks take turns word by
// word. Everything about what is where and when, and how stretched a word is at a moment, is in plan.ts; this file
// draws that for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { bandsAt, edgeOf, liveAt, pictureOf, plan, resolve, sliceReach, type Pose, type Unit } from './plan';

/** The rows of a unit at rest, in one colour (px in the block). */
const Rows: React.FC<{ unit: Unit; family: string; o: Options; colour: string }> = ({ unit, family, o, colour }) => (
  <>
    {unit.rows.map((row, i) => (
      <div
        key={i}
        style={{
          position: 'absolute',
          left: row.x,
          top: row.y,
          width: row.w + 2,
          height: unit.size,
          // a script the font lacks falls back to the system's font, never to boxes
          fontFamily: `"${family}", sans-serif`,
          fontWeight: o.weight,
          fontSize: unit.size,
          lineHeight: 1,
          whiteSpace: 'pre',
          color: colour,
          transform: `scaleY(${o.tall})`,
          transformOrigin: '50% 0%',
        }}
      >
        {row.text}
      </div>
    ))}
  </>
);

/** The unit at one pose: stretched about its middle, blurred as it smears, broken into slices when the style has them. */
const Block: React.FC<{ unit: Unit; pose: Pose; family: string; o: Options; colour: string; opacity: number }> = ({ unit, pose, family, o, colour, opacity }) => {
  const { block, size } = unit;
  const blur = pose.blur * size;
  const rows = <Rows unit={unit} family={family} o={o} colour={colour} />;
  const reach = sliceReach(unit, o) * pose.slice;
  const n = unit.slices.length;
  return (
    <div
      style={{
        position: 'absolute',
        left: block.x,
        top: block.y,
        width: block.w,
        height: block.h,
        transformOrigin: '50% 50%',
        transform: `scale(${pose.sx.toFixed(4)}, ${pose.sy.toFixed(4)})`,
        filter: blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : undefined,
        opacity,
      }}
    >
      {n > 0 && reach > 0.5
        ? unit.slices.map((off, i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                inset: 0,
                // a thin upright slice of the word, pulled sideways its own way
                clipPath: `inset(-50% ${(100 - ((i + 1) * 100) / n).toFixed(3)}% -50% ${((i * 100) / n).toFixed(3)}%)`,
                transform: `translateX(${(off * reach).toFixed(1)}px)`,
              }}
            >
              {rows}
            </div>
          ))
        : rows}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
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
  const first = o.inkA || colours?.word || '#ffffff';
  // the second ink is the style's own when the video gives no accent: never the same white as the first
  const second = o.swap === 'picture' ? o.darkInk : (options as Partial<Options>)?.inkB ? o.inkB : (colours?.accent ?? o.inkB);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {live.map(({ unit, pose }) => {
        const colour = unit.ink === 1 ? second : first;
        const bands = bandsAt(p, unit, t);
        return (
          <React.Fragment key={unit.id}>
            <Block unit={unit} pose={pose} family={font.family} o={o} colour={colour} opacity={pose.alpha * pose.letters} />
            {bands.map((b, k) => (
              <div
                key={`b${k}`}
                style={{
                  position: 'absolute',
                  left: b.x,
                  top: b.y,
                  width: b.w,
                  height: b.h,
                  borderRadius: b.r,
                  // a filled bar, or an oval drawn as a ring of the ink
                  background: b.ring ? undefined : colour,
                  border: b.ring ? `${b.ring.toFixed(1)}px solid ${colour}` : undefined,
                  boxSizing: 'border-box',
                  opacity: b.alpha * pose.alpha,
                }}
              />
            ))}
          </React.Fragment>
        );
      })}
    </RegionClip>
  );
};

export default {
  Scene,
  defaults: DEFAULTS,
  // light ink wants a dark picture; with the picture swap, every other word wants it light under dark ink
  picture: (lines, options, manifest) => pictureOf(lines, options, manifest),
} satisfies Typokinetic<Options>;
