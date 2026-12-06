// colour-cycle: the whole line at once, in rows fitted to the width and centred. It fades up with a slight slide, then
// its colour steps through a palette (or pulses between its colours) while it holds, and the next line cuts it for a
// new palette. Everything about what is where and when is in plan.ts; this file draws the plan at the frame, inside
// the region: the halo is text-shadow in the line's colour, the ghosts look is outlined copies of the rows.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { GHOSTS, luminance, paletteFor } from './palette';
import { arrivalAt, colourAt, ease, edgeOf, plan, presenceAt, screensAt, trusted, type Screen } from './plan';

/** The halo of a line: text-shadow layers in its colour, radii scaled from the row's size, softly dark inside for reading. */
const shadowOf = (colour: string, size: number, glow: number): string => {
  // a pale colour gets a stronger dark edge so it keeps apart from a light picture
  const pale = luminance(colour) > 0.6;
  const dark = pale
    ? `0 0 ${(size * 0.05).toFixed(1)}px rgba(0,0,0,0.85), 0 0 ${(size * 0.12).toFixed(1)}px rgba(0,0,0,0.7)`
    : `0 0 ${(size * 0.08).toFixed(1)}px rgba(0,0,0,0.55)`;
  if (glow <= 0.02) return dark;
  const r = [0.04, 0.12, 0.32].map(k => (k * size).toFixed(1));
  return [dark, `0 0 ${r[0]}px ${colour}`, `0 0 ${r[1]}px ${colour}`, `0 0 ${r[2]}px ${colour}`].join(', ');
};

const Line: React.FC<{ screen: Screen; o: Options; t: number; family: string; palette: string[] }> = ({ screen, o, t, family, palette }) => {
  const presence = presenceAt(screen, o, t);
  const slide = 1 - ease(arrivalAt(screen, o, t));
  const { colour, glow } = colourAt(screen, o, palette, t);
  const arriving = t < screen.from + o.enterTime;
  // the outlines are there while a line arrives (or leaves) in the ghosts look: offset from the letters, closing in
  const apart = (arriving ? o.enter === 'ghosts' : o.exit === 'ghosts') ? 1 - ease(presence) : 0;
  const halo = o.glow.on ? o.glow.strength * glow : 0;
  return (
    <>
      {screen.rows.map((row, i) => {
        const base: React.CSSProperties = {
          position: 'absolute',
          left: row.x + screen.slide.dx * slide,
          top: row.y + screen.slide.dy * slide,
          width: row.w,
          // a script the font lacks falls back to the system's font, never to boxes
          fontFamily: `"${family}", sans-serif`,
          fontWeight: o.weight,
          fontSize: row.size,
          lineHeight: 1,
          whiteSpace: 'pre',
        };
        return (
          <React.Fragment key={i}>
            {apart > 0.01 &&
              GHOSTS.map((c, g) => {
                const a = (Math.PI * 2 * g) / GHOSTS.length - Math.PI / 2;
                const d = apart * row.size * 0.3;
                return (
                  <div
                    key={g}
                    style={{
                      ...base,
                      transform: `translate(${(Math.cos(a) * d).toFixed(2)}px, ${(Math.sin(a) * d).toFixed(2)}px)`,
                      color: 'transparent',
                      WebkitTextStroke: `${Math.max(1.5, row.size * 0.018).toFixed(1)}px ${c}`,
                      opacity: Math.min(1, apart * 3),
                    }}
                  >
                    {row.text}
                  </div>
                );
              })}
            <div style={{ ...base, color: colour, opacity: ease(presence), textShadow: shadowOf(colour, row.size, halo) }}>{row.text}</div>
          </React.Fragment>
        );
      })}
    </>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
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
  const live = screensAt(p, t);
  if (!live.length) return null;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ screen }) => (
        <Line key={screen.id} screen={screen} o={o} t={t} family={font.family} palette={paletteFor(o.palette, colours, screen.seed)} />
      ))}
    </RegionClip>
  );
};

// the colours are made to read on a dark picture
export default { Scene, defaults: DEFAULTS, picture: () => () => 'dark' } satisfies Typokinetic<Options>;
