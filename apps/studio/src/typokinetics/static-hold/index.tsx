// static-hold: a line that sits still while a constant glitch lives on its letters (VHS tears, a ghost copy jumping
// sideways, colour fringing, or the line's ends eaten into crawling fragments). Everything about what is where and
// when is in plan.ts, and what the noise looks like at a moment is in glitch.ts; this file draws that for the current
// frame, from copies of the line's own text (clipped, shifted, stretched or coloured), inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { frameAt, isClean, NOISE_COLOURS, TEAR_COLOURS, type Rect } from './glitch';
import { DEFAULTS, type Options } from './options';
import { edgeOf, plan, resolve, unitsAt, type Unit } from './plan';

const RED = '#ff2a3d';
const CYAN = '#18e4ff';
const FALLBACK = '#ffffff';
const BIG = 20000;

/** A clip path that shows only these rectangles (px in the element), or, with `holes`, everything except them. */
const rectPath = (rects: Rect[], holes = false) =>
  `path(${holes ? 'evenodd, ' : ''}"${holes ? `M${-BIG} ${-BIG}h${2 * BIG}v${2 * BIG}h${-2 * BIG}z` : ''}${rects.map(c => `M${c.x.toFixed(1)} ${c.y.toFixed(1)}h${c.w.toFixed(1)}v${c.h.toFixed(1)}h${(-c.w).toFixed(1)}z`).join('')}")`;

type Look = { family: string; o: Options; colour: string };

/** One copy of the line's text, in a colour; `style` clips, moves or stretches the whole copy. */
const Copy: React.FC<{ unit: Unit; look: Look; colour?: string; style?: React.CSSProperties; shadow?: boolean }> = ({ unit, look, colour, style, shadow }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: unit.block.w, height: unit.block.h, ...style }}>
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
          fontStyle: look.o.italic ? 'italic' : 'normal',
          fontSize: unit.size,
          letterSpacing: `${look.o.tracking}em`,
          lineHeight: 1,
          whiteSpace: 'pre',
          color: colour ?? look.colour,
          // a soft dark edge keeps the letters readable on a busy picture
          textShadow: shadow ? '0 0.03em 0.14em rgba(0,0,0,0.5)' : undefined,
        }}
      >
        {row.text}
      </div>
    ))}
  </div>
);

const Line: React.FC<{ unit: Unit; look: Look; t: number }> = ({ unit, look, t }) => {
  const fr = frameAt(unit.spec, t);
  const { block } = unit;
  const band = (y0: number, y1: number) => `inset(${y0.toFixed(1)}px -3000px ${(block.h - y1).toFixed(1)}px -3000px)`;
  const clean = isClean(fr);
  return (
    <div
      style={{
        position: 'absolute',
        left: block.x,
        top: block.y,
        width: block.w,
        height: block.h,
        transform: clean ? undefined : `translate(${fr.jolt.dx.toFixed(2)}px, ${fr.jolt.dy.toFixed(2)}px) scale(${fr.scale.toFixed(4)})`,
        transformOrigin: '50% 50%',
      }}
    >
      {fr.fringe && <Copy unit={unit} look={look} colour={RED} style={{ transform: `translate(${(-fr.fringe.dx).toFixed(2)}px, ${fr.fringe.dy.toFixed(2)}px)`, opacity: 0.9 }} />}
      {fr.fringe && <Copy unit={unit} look={look} colour={CYAN} style={{ transform: `translate(${fr.fringe.dx.toFixed(2)}px, ${(-fr.fringe.dy).toFixed(2)}px)`, opacity: 0.9 }} />}
      {fr.ghosts.map((g, i) => (
        <Copy key={`g${i}`} unit={unit} look={look} colour={g.c >= 0 ? TEAR_COLOURS[g.c % 2] : undefined} style={{ transform: `translate(${g.dx.toFixed(1)}px, ${g.dy.toFixed(1)}px)`, opacity: g.a }} />
      ))}
      <Copy unit={unit} look={look} shadow style={fr.holes.length ? { clipPath: rectPath(fr.holes, true) } : undefined} />
      {fr.shifts.map((s, i) => (
        <Copy key={`s${i}`} unit={unit} look={look} style={{ clipPath: band(s.y0, s.y1), transform: `translate(${s.dx.toFixed(1)}px, ${s.dy.toFixed(1)}px)${s.flip ? ' scaleX(-1)' : ''}`, transformOrigin: '50% 50%' }} />
      ))}
      {fr.smears.map((m, i) => (
        <Copy key={`m${i}`} unit={unit} look={look} style={{ clipPath: rectPath(m.rects), transform: `translateX(${m.dx.toFixed(1)}px)` }} />
      ))}
      {fr.bits.length > 0 && (
        <div style={{ position: 'absolute', left: 0, top: 0, width: block.w, height: block.h, clipPath: rectPath(fr.bits), background: look.colour }} />
      )}
      {fr.streaks.map((s, i) => (
        <Copy
          key={`t${i}`}
          unit={unit}
          look={look}
          colour={TEAR_COLOURS[s.c % 2]}
          style={{ clipPath: band(s.y0, s.y1), transform: `translateX(${s.dx.toFixed(1)}px) scaleX(${s.k.toFixed(2)})`, transformOrigin: `${(s.ox * 100).toFixed(0)}% 50%`, opacity: 0.92 }}
        />
      ))}
      {fr.noise.map(n => (
        <Copy key={`n${n.c}`} unit={unit} look={look} colour={NOISE_COLOURS[n.c % NOISE_COLOURS.length]} style={{ clipPath: rectPath(n.rects) }} />
      ))}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight), style: o.italic ? 'italic' : 'normal' });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, o.tracking, o.italic, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = unitsAt(p, t);
  if (!live.length) return null;
  const look: Look = { family: font.family, o, colour: o.colour || colours?.word || FALLBACK };
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(unit => (
        <Line key={unit.id} unit={unit} look={look} t={t} />
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
