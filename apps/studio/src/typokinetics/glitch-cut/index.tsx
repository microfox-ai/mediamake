// glitch-cut: one word (or line) a screen that comes in through slices and colour-split copies, holds clean with a small
// shake now and then, and tears or squashes away as the next one cuts in. Everything about what is where and when is in
// plan.ts, and how a word looks at a moment is in glitch.ts; this file draws that for the current frame.
import React, { useMemo } from 'react';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { useVideoConfig } from 'remotion';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { isClean, type Frame, type Rect } from './glitch';
import { DEFAULTS, type Options } from './options';
import { edgeOf, liveAt, plan, resolve, type Unit } from './plan';

const RED = '#ff1f3d';
const CYAN = '#12e6ff';
const FLECKS = [RED, CYAN, '#ffffff'];
const PILLARS = ['#35ff3f', '#ff2a2a', '#3a55ff'];

/** A clip path that shows only these rectangles (px in the element). */
const cellPath = (cells: Rect[]) => `path("${cells.map(c => `M${c.x.toFixed(1)} ${c.y.toFixed(1)}h${c.w.toFixed(1)}v${c.h.toFixed(1)}h${(-c.w).toFixed(1)}z`).join('')}")`;

type Look = { family: string; o: Options; colour: string };

/** The rows of a unit as text, in one colour, shifted by dx. */
const Rows: React.FC<{ unit: Unit; look: Look; colour: string; dx?: number; mode?: 'solid' | 'blend' | 'outline'; extra?: React.CSSProperties }> = ({ unit, look, colour, dx = 0, mode = 'solid', extra }) => (
  <div
    style={{
      position: 'absolute',
      inset: 0,
      transform: dx ? `translateX(${dx.toFixed(2)}px)` : undefined,
      mixBlendMode: mode === 'blend' ? 'screen' : undefined,
      opacity: mode === 'blend' ? 0.92 : undefined,
      ...extra,
    }}
  >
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
          color: mode === 'outline' ? 'transparent' : colour,
          WebkitTextStroke: mode === 'outline' ? `${Math.max(1.5, unit.size * 0.02)}px ${colour}` : undefined,
        }}
      >
        {row.text}
      </div>
    ))}
  </div>
);

/** One whole copy of a unit: the red and cyan copies when the colours are split, then the word itself. */
const Layer: React.FC<{ unit: Unit; frame: Frame; look: Look; dx: number; main: React.CSSProperties }> = ({ unit, frame, look, dx, main }) => (
  <>
    {frame.split > 0.4 && <Rows unit={unit} look={look} colour={RED} dx={dx - frame.split} mode="blend" />}
    {frame.split > 0.4 && <Rows unit={unit} look={look} colour={CYAN} dx={dx + frame.split} mode="blend" />}
    <Rows unit={unit} look={look} colour={look.colour} dx={dx} extra={main} />
  </>
);

const Block: React.FC<{ unit: Unit; frame: Frame; look: Look }> = ({ unit, frame, look }) => {
  const { block, size } = unit;
  const { o } = look;
  const glowPx = size * 0.14 * o.glow;
  // a soft dark edge keeps the letters readable on a busy picture; the glow is the word's own colour
  const shadow = [`0 0.03em 0.14em rgba(0,0,0,0.5)`, glowPx > 0.5 ? `0 0 ${glowPx.toFixed(1)}px ${look.colour}` : ''].filter(Boolean).join(', ');
  const main: React.CSSProperties = {
    textShadow: shadow,
    ...(o.scanlines && { WebkitMaskImage: 'repeating-linear-gradient(0deg, #000 0, #000 2px, rgba(0,0,0,0.3) 2px, rgba(0,0,0,0.3) 4px)', maskImage: 'repeating-linear-gradient(0deg, #000 0, #000 2px, rgba(0,0,0,0.3) 2px, rgba(0,0,0,0.3) 4px)' }),
  };
  const clean = isClean(frame);
  const hidden = frame.cells !== null && frame.cells.length === 0;
  return (
    <div
      style={{
        position: 'absolute',
        left: block.x,
        top: block.y,
        width: block.w,
        height: block.h,
        opacity: frame.alpha,
        transform: `scale(${frame.sx.toFixed(3)}, ${(frame.sy * unit.stretch).toFixed(3)})`,
        transformOrigin: '50% 50%',
      }}
    >
      {o.echo && <Rows unit={unit} look={look} colour={look.colour} dx={size * 0.05} mode="outline" extra={{ top: size * 0.04, opacity: 0.55 }} />}
      {!hidden && (
        <div style={{ position: 'absolute', inset: 0, clipPath: frame.cells ? cellPath(frame.cells) : undefined }}>
          {clean ? (
            <Rows unit={unit} look={look} colour={look.colour} extra={main} />
          ) : frame.slices.length ? (
            frame.slices.map((s, i) =>
              s.hide ? null : (
                <div key={i} style={{ position: 'absolute', inset: 0, clipPath: `inset(${(Math.max(0, s.y0 - 0.004) * 100).toFixed(2)}% -100% ${(Math.max(0, 1 - s.y1 - 0.004) * 100).toFixed(2)}% -100%)` }}>
                  <Layer unit={unit} frame={frame} look={look} dx={s.dx} main={main} />
                </div>
              ),
            )
          ) : (
            <Layer unit={unit} frame={frame} look={look} dx={0} main={main} />
          )}
        </div>
      )}
      {frame.pillars.map((pl, i) => (
        <div key={`p${i}`} style={{ position: 'absolute', left: pl.x, top: pl.y0, width: pl.w, height: Math.max(0, pl.y1 - pl.y0), background: PILLARS[pl.c % 3], opacity: pl.a }} />
      ))}
      {frame.flecks.map((f, i) => (
        <div key={`f${i}`} style={{ position: 'absolute', left: f.x, top: f.y, width: f.w, height: f.h, background: FLECKS[f.c % 3] }} />
      ))}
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
      {live.map(({ unit, frame }) => {
        const word = colours?.word ?? '#ffffff';
        const colour = unit.colourIx >= 0 ? o.palette[unit.colourIx] : unit.hero && colours?.hero ? colours.hero : word;
        return <Block key={unit.id} unit={unit} frame={frame} look={{ family: font.family, o, colour }} />;
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
