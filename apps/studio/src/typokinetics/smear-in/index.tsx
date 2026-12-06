// smear-in: one word a screen that slams in from the side as a horizontal smear of copies, sharpens into the word within
// a few frames, holds glowing with thin light streaks and a slight wobble, and smears away as the next word arrives.
// Everything about what is where and when is in plan.ts, and how a word looks at a moment is in smear.ts; this file
// draws that for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { rng } from '../random';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { mix } from './colour';
import { DEFAULTS, type Options } from './options';
import { edgeOf, liveAt, plan, resolve, type Unit } from './plan';
import type { Phase } from './smear';

type Look = { family: string; o: Options; word: string; glow: string; heroColour: string };

/** The glow around letters of a colour: the same at every moment, scaled from the size. */
const glowOf = (g: string, size: number, k: number) =>
  [`0 0.03em 0.12em rgba(0,0,0,0.5)`, k > 0 ? `0 0 ${(size * 0.06 * k).toFixed(1)}px ${g}, 0 0 ${(size * 0.2 * k).toFixed(1)}px ${g}, 0 0 ${(size * 0.45 * k).toFixed(1)}px ${g}` : ''].filter(Boolean).join(', ');

/** The rows of a unit as text, in one colour. */
const Rows: React.FC<{ unit: Unit; look: Look; colour: string; style?: React.CSSProperties; hero?: { colour: string; glow: number } }> = ({ unit, look, colour, style, hero }) => (
  <div style={{ position: 'absolute', inset: 0, ...style }}>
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
          fontFamily: `"${look.family}", sans-serif`,
          fontWeight: look.o.weight,
          fontSize: unit.size,
          letterSpacing: `${look.o.tracking}em`,
          lineHeight: 1,
          whiteSpace: 'pre',
          color: colour,
          transform: look.o.slant ? `skewX(${-look.o.slant}deg)` : undefined,
        }}
      >
        {hero ? row.text.split(' ').map((w, k) => <React.Fragment key={k}>{k ? ' ' : ''}{row.marks[k] ? <span style={{ color: hero.colour, textShadow: glowOf(hero.colour, unit.size, hero.glow) }}>{w}</span> : w}</React.Fragment>) : row.text}
      </div>
    ))}
  </div>
);

/** Thin light lines through the word: a few upright ones and one flat flare. Their places come from the word's text. */
const Rays: React.FC<{ unit: Unit; glow: string; alpha: number }> = ({ unit, glow, alpha }) => {
  const { block, size } = unit;
  const rand = rng(unit.spec.seed);
  const lines = Array.from({ length: 5 }, () => ({ x: 0.06 + 0.88 * rand(), h: 2 + 1.2 * rand(), w: 0.014 + 0.016 * rand() }));
  const up = (c: string) => `linear-gradient(to bottom, transparent, ${c} 38%, #ffffff 50%, ${c} 62%, transparent)`;
  return (
    <>
      {lines.map((l, i) => (
        <div key={i} style={{ position: 'absolute', left: block.w * l.x, top: block.h / 2 - (size * l.h) / 2, width: Math.max(2, size * l.w), height: size * l.h, background: up(glow), opacity: 0.95 * alpha }} />
      ))}
      <div
        style={{
          position: 'absolute',
          left: -block.w * 0.2,
          top: block.h / 2 - Math.max(1, size * 0.006),
          width: block.w * 1.4,
          height: Math.max(2, size * 0.012),
          background: `linear-gradient(to right, transparent, ${glow} 50%, transparent)`,
          opacity: 0.8 * alpha,
        }}
      />
    </>
  );
};

const Word: React.FC<{ unit: Unit; phase: Phase; look: Look }> = ({ unit, phase, look }) => {
  const { block, size } = unit;
  const { o } = look;
  const { s, trail, alpha } = phase;
  const amp = unit.hero ? o.hero : 1;
  const N = o.smear.copies;
  const slideX = phase.slide * unit.slide;
  // a steady glow: the same at every moment of the hold
  const k = o.glow.strength * (unit.hero ? 1 + 0.5 * (amp - 1) : 1);
  const g = look.glow;
  const shadow = glowOf(g, size, k);
  const copies = s > 0.005 ? Array.from({ length: N - 1 }, (_, n) => n + 1) : [];
  return (
    <div
      style={{
        position: 'absolute',
        left: block.x + phase.wx * size,
        top: block.y + phase.wy * size,
        width: block.w,
        height: block.h,
        transform: `rotate(${phase.rot.toFixed(2)}deg)`,
        transformOrigin: '50% 50%',
      }}
    >
      {o.rays && <div style={{ position: 'absolute', inset: 0, transform: `translateX(${slideX.toFixed(1)}px)` }}><Rays unit={unit} glow={g} alpha={alpha * (1 - 0.6 * s)} /></div>}
      {o.bar && phase.phase === 'in' && s > 0.02 && (
        <div
          style={{
            position: 'absolute',
            left: -unit.trail * 0.4 + slideX * 0.5,
            top: block.h * 0.12,
            width: block.w + unit.trail * 0.8,
            height: block.h * 0.76,
            background: 'rgba(255,255,255,0.92)',
            opacity: Math.min(1, s * 1.4) * 0.85,
            filter: `blur(${(size * 0.12).toFixed(1)}px)`,
            transform: `scaleX(${(0.6 + 0.4 * s).toFixed(2)})`,
          }}
        />
      )}
      {copies.length > 0 && (
        <div style={{ position: 'absolute', inset: 0, filter: `blur(${(s * size * 0.03).toFixed(1)}px)` }}>
          {[...copies].reverse().map(n => {
            const f = n / N;
            const off = slideX + trail * s * unit.trail * f;
            return (
              <Rows
                key={n}
                unit={unit}
                look={look}
                colour={mix(look.word, g, Math.min(1, f * 1.6))}
                style={{ transform: `translateX(${off.toFixed(1)}px) scaleX(${(1 + 0.45 * s * f).toFixed(3)})`, transformOrigin: trail > 0 ? '0% 50%' : '100% 50%', opacity: alpha * 0.85 * Math.pow(1 - f, 1.1) * Math.min(1, s * 3) }}
              />
            );
          })}
        </div>
      )}
      <Rows
        unit={unit}
        look={look}
        colour={look.word}
        hero={unit.gold ? { colour: look.heroColour, glow: k } : undefined}
        style={{ transform: `translateX(${slideX.toFixed(1)}px)`, opacity: alpha, filter: s > 0.01 ? `blur(${(s * size * 0.05).toFixed(1)}px)` : undefined, textShadow: shadow }}
      />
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
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, o.tracking, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = liveAt(p, t);
  if (!live.length) return null;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ unit, phase }) => {
        // only a marked word takes the hero colour: the video's, else the style's own
        const word = colours?.word ?? '#ffffff';
        const glow = o.glow.colour;
        const heroColour = colours?.hero ?? o.heroColour;
        return <Word key={unit.id} unit={unit} phase={phase} look={{ family: font.family, o, word, glow, heroColour }} />;
      })}
    </RegionClip>
  );
};

// white type with a glow needs a dark picture under it
export default { Scene, defaults: DEFAULTS, picture: () => () => 'dark' } satisfies Typokinetic<Options>;
