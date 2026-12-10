// glow-on: one word or a short phrase a screen, centred. It shows in dim grey, lights up to a glowing colour, holds
// long enough to read, dims back to grey and is replaced. Everything about what is where and when is in plan.ts; this
// file draws the plan at the frame, inside the region: the halo is text-shadow in the piece's colour on a copy of the
// text under the letters, the blur is a CSS filter on the piece, and the LED texture is a mask of dots over the letters.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { coloursOf, greyOf, mix } from './palette';
import { colourIndices, edgeOf, letterLitAt, motionAt, piecesAt, plan, resolve, type Piece, type StylePlan } from './plan';

/** A hero word's colour is mixed this far toward white, and its halo is this much stronger. */
const HERO_WHITE = 0.35;
const HERO_GLOW = 1.4;

/** The halo of a piece: text-shadow layers in its colour, radii scaled from the type size. A stronger glow adds layers. */
const haloOf = (colour: string, size: number, glow: number): string => {
  const r = [0.05, 0.16, 0.4].map(k => (k * size).toFixed(1));
  const layers = [`0 0 ${r[0]}px ${colour}`, `0 0 ${r[1]}px ${colour}`, `0 0 ${r[2]}px ${colour}`];
  if (glow > 1) layers.push(`0 0 ${r[1]}px ${colour}`, `0 0 ${(+r[2] * 1.5).toFixed(1)}px ${colour}`);
  if (glow > 2) layers.push(`0 0 ${(+r[2] * 2).toFixed(1)}px ${colour}`);
  return layers.join(', ');
};

const Piece: React.FC<{ p: StylePlan; pc: Piece; t: number; family: string; o: Options; colour: string }> = ({ p, pc, t, family, o, colour }) => {
  const m = motionAt(p, pc, t);
  const grey = greyOf(o.dim.level);
  const lit = m.lit;
  const bright = pc.hero ? mix(colour, '#ffffff', HERO_WHITE) : colour;
  const strength = o.glow * (pc.hero ? HERO_GLOW : 1);
  const flickering = o.enter === 'flicker' && t >= pc.lightFrom && t < pc.lightTo;
  const cell = Math.max(2, pc.size * o.led.cell);
  const dots = o.led.on
    ? {
        WebkitMaskImage: 'radial-gradient(circle at 50% 50%, #000 52%, transparent 62%)',
        maskImage: 'radial-gradient(circle at 50% 50%, #000 52%, transparent 62%)',
        WebkitMaskSize: `${cell}px ${cell}px`,
        maskSize: `${cell}px ${cell}px`,
      }
    : undefined;
  const base: React.CSSProperties = {
    position: 'absolute',
    // a script the font lacks falls back to the system's font, never to boxes
    fontFamily: `"${family}", sans-serif`,
    fontWeight: o.weight,
    fontSize: pc.size,
    letterSpacing: `${o.tracking}em`,
    lineHeight: 1,
    whiteSpace: 'pre',
  };
  // the number of the first letter of each row, for the letters' own flicker
  const starts = pc.rows.reduce<number[]>((a, row, i) => [...a, i ? a[i - 1] + [...pc.rows[i - 1].text].length : 0], []);
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        transform: `translate(${(m.dx + m.wobble.x).toFixed(2)}px, ${m.wobble.y}px)`,
        filter: m.blur > 0.05 ? `blur(${m.blur.toFixed(2)}px)` : undefined,
      }}
    >
      {pc.rows.map((row, r) => {
        const left = row.x;
        const top = row.y;
        if (flickering) {
          // letters light unevenly: each is grey or its colour, with its own halo
          const letters = [...row.text];
          return (
            <div key={r} style={{ ...base, left, top, color: grey }}>
              {letters.map((ch, i) => {
                const k = letterLitAt(p, pc, starts[r] + i, t);
                return (
                  <span key={i} style={{ color: mix(grey, bright, k), textShadow: k > 0.01 ? haloOf(colour, pc.size, strength) : undefined, opacity: 1 }}>
                    {ch}
                  </span>
                );
              })}
            </div>
          );
        }
        return (
          <React.Fragment key={r}>
            {lit > 0.01 && o.glow > 0 && (
              <div style={{ ...base, left, top, color: 'transparent', opacity: Math.min(1, lit * strength), textShadow: haloOf(colour, pc.size, strength) }}>{row.text}</div>
            )}
            <div
              style={{
                ...base,
                left,
                top,
                color: mix(grey, bright, lit),
                // a soft dark edge keeps the grey readable on a bright picture
                textShadow: lit < 1 ? `0 0 ${(pc.size * 0.1).toFixed(1)}px rgba(0,0,0,${(0.6 * (1 - lit)).toFixed(2)})` : undefined,
                ...dots,
              }}
            >
              {row.text}
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, o.tracking, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  const palette = useMemo(() => coloursOf(o, colours), [o, colours?.accent, colours?.hero, colours?.word]);
  const picks = useMemo(() => (p ? colourIndices(p, palette.length) : new Map<string, number>()), [p, palette.length]);
  if (!p) return null;
  const live = piecesAt(p, t);
  if (!live.length) return null;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(pc => (
        <Piece key={pc.id} p={p} pc={pc} t={t} family={font.family} o={o} colour={palette[picks.get(pc.id) ?? 0] ?? palette[0]} />
      ))}
    </RegionClip>
  );
};

// the glow needs a dark picture under it
export default { Scene, defaults: DEFAULTS, picture: () => () => 'dark' } satisfies Typokinetic<Options>;
