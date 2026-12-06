// boiling-block: a whole line of lettering holds still while its outlines are redrawn every few frames, so the letters
// boil, jitter and skew like stop-motion. Everything about what is where and when, and how each drawing moves, is in
// plan.ts; this file draws the drawing of the current frame: a displacement filter sized to the block, its seed
// changed every drawing, and a small turn and skew of each letter on the same step.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options, type Texture } from './options';
import { blockOf, drawingAt, edgeOf, fontOf, jitterOf, piecesOf, plan, screensAt, trusted, type Drawing, type Screen, type StylePlan } from './plan';

/**
 * How each texture's outlines are redrawn: the noise's grain (`freq` features a size), its detail (`octaves`), how far
 * it pushes the edges at the boil's strength 1 (`push`, a share of the size), and whether the edges are then pooled
 * like wet ink (`ink`).
 */
const LOOK: Record<Texture, { freq: number; octaves: number; push: number; ink?: boolean }> = {
  marker: { freq: 2.2, octaves: 2, push: 0.055 },
  'cut paper': { freq: 0.9, octaves: 1, push: 0.04 },
  torn: { freq: 8, octaves: 3, push: 0.05 },
  'ink smear': { freq: 2.6, octaves: 2, push: 0.06, ink: true },
  sketch: { freq: 2, octaves: 2, push: 0.03 },
};

/** One displacement filter: the drawing's own noise (its seed is the screen's and the drawing's), sized to the element. */
const Boil: React.FC<{ id: string; size: number; seed: number; texture: Texture; move: number }> = ({ id, size, seed, texture, move }) => {
  const look = LOOK[texture];
  const freq = look.freq / Math.max(1, size);
  return (
    <filter id={id} x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency={freq.toFixed(5)} numOctaves={look.octaves} seed={seed} result="noise" />
      <feDisplacementMap in="SourceGraphic" in2="noise" scale={(look.push * size * move).toFixed(2)} xChannelSelector="R" yChannelSelector="G" result="moved" />
      {look.ink && (
        <>
          <feGaussianBlur in="moved" stdDeviation={(size * (0.012 + 0.004 * Math.max(0, move - 1))).toFixed(2)} result="soft" />
          <feComponentTransfer in="soft">
            <feFuncA type="linear" slope="6" intercept="-2.4" />
          </feComponentTransfer>
        </>
      )}
    </filter>
  );
};

type LayerProps = {
  screen: Screen;
  drawing: Drawing;
  texture: Texture;
  family: string;
  /** Where the layer's box starts in frame pixels. */
  origin: { x: number; y: number };
  colour: string;
  outline?: boolean;
  /** Offsets the letters' jitter so a second copy moves its own way. */
  salt: number;
  shadow?: string;
};

/** The rows of a screen, letter by letter (a non-Latin word as a whole), each piece turned and skewed for this drawing. */
const Letters: React.FC<LayerProps> = ({ screen, drawing, texture, family, origin, colour, outline, salt, shadow }) => {
  let index = salt;
  return (
    <>
      {screen.rows.map((row, r) => (
        <div
          key={r}
          style={{
            position: 'absolute',
            left: row.x - origin.x,
            top: row.y - origin.y,
            // a script the font lacks falls back to the system's font, never to boxes
            fontFamily: `"${family}", sans-serif`,
            fontSize: row.size,
            lineHeight: 1,
            whiteSpace: 'pre',
            color: outline ? 'transparent' : colour,
            WebkitTextStroke: outline ? `${Math.max(1.2, row.size * 0.022).toFixed(2)}px ${colour}` : undefined,
            textShadow: shadow,
          }}
        >
          {piecesOf(row.text).map((piece, k) => {
            const j = jitterOf(screen.seed, drawing.step, index++, drawing.move, texture);
            return (
              <span
                key={k}
                style={{
                  display: 'inline-block',
                  transform: `translate(${(j.dx * row.size).toFixed(2)}px, ${(j.dy * row.size).toFixed(2)}px) rotate(${j.rot.toFixed(2)}deg) skewX(${j.skew.toFixed(2)}deg)`,
                }}
              >
                {piece}
              </span>
            );
          })}
        </div>
      ))}
    </>
  );
};

const Block: React.FC<{ p: StylePlan; screen: Screen; t: number; family: string; word: string; second: string }> = ({ p, screen, t, family, word, second }) => {
  const d = drawingAt(p, screen, t);
  const b = blockOf(screen.seed, d.step, d);
  const { size, block } = screen;
  const pad = size * 0.4;
  const origin = { x: block.x - pad, y: block.y - pad };
  const box = { position: 'absolute' as const, inset: 0 };
  const key = `bb${screen.id.replace(/[^\w-]/g, '_')}`;
  const seed = (n: number) => (screen.seed * 31 + d.step * 7 + n) % 9973;
  const texture = p.texture;
  const ink = texture === 'ink smear';
  // a soft dark edge keeps light letters readable on a busy picture
  const shadow = ink || texture === 'sketch' ? undefined : `0 ${(size * 0.02).toFixed(1)}px ${(size * 0.1).toFixed(1)}px rgba(0,0,0,0.45)`;
  const common = { screen, drawing: d, texture, family, origin };
  // the scramble and the scribble draw a second copy over the first, off by a little: a doubled, overprinted drawing
  const doubled = d.phase === 'scramble' || (d.phase === 'scribble' && d.scribble > 0.3);
  return (
    <div
      style={{
        position: 'absolute',
        left: origin.x,
        top: origin.y,
        width: block.w + 2 * pad,
        height: block.h + 2 * pad,
        transform: `translate(${(b.dx * size).toFixed(2)}px, ${(b.dy * size).toFixed(2)}px) rotate(${b.rot.toFixed(2)}deg) skewX(${b.skew.toFixed(2)}deg)`,
        transformOrigin: '50% 50%',
      }}
    >
      <svg width={0} height={0} style={{ position: 'absolute' }}>
        <defs>
          <Boil id={`${key}a`} size={size} seed={seed(0)} texture={texture} move={d.move} />
          <Boil id={`${key}b`} size={size} seed={seed(41)} texture={texture} move={Math.max(d.move, 1)} />
          <Boil id={`${key}c`} size={size} seed={seed(83)} texture={texture} move={Math.max(d.move, 1)} />
        </defs>
      </svg>
      {texture === 'cut paper' && (
        <div style={{ ...box, filter: `url(#${key}a)`, transform: `translate(${(size * 0.035).toFixed(1)}px, ${(size * 0.045).toFixed(1)}px)` }}>
          <Letters {...common} colour="rgba(0,0,0,0.55)" salt={0} />
        </div>
      )}
      <div style={{ ...box, filter: `url(#${key}a)` }}>
        <Letters {...common} colour={word} salt={0} shadow={shadow} />
      </div>
      {texture === 'sketch' && (
        <>
          <div style={{ ...box, filter: `url(#${key}b)`, transform: `translate(${(-size * 0.025).toFixed(1)}px, ${(-size * 0.02).toFixed(1)}px)` }}>
            <Letters {...common} colour={second} outline salt={500} />
          </div>
          <div style={{ ...box, filter: `url(#${key}c)`, transform: `translate(${(size * 0.02).toFixed(1)}px, ${(size * 0.025).toFixed(1)}px)` }}>
            <Letters {...common} colour={second} outline salt={900} />
          </div>
        </>
      )}
      {doubled && (
        <div style={{ ...box, filter: `url(#${key}b)`, opacity: 0.6, transform: `translate(${(size * 0.05).toFixed(1)}px, ${(-size * 0.03).toFixed(1)}px)` }}>
          <Letters {...common} colour={word} salt={1000} />
        </div>
      )}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(fontOf(o), { weight: '400' });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, 400) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = screensAt(p, t);
  if (!live.length) return null;
  const word = colours?.word ?? '#ffffff';
  const second = colours?.accent ?? '#141414';
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(screen => (
        <Block key={screen.id} p={p} screen={screen} t={t} family={font.family} word={word} second={second} />
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
