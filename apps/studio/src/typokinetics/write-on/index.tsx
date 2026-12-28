// write-on: each word written in a script hand as it is sung, a bright pen tip riding the front of the writing; the
// line holds, then leaves (the pen runs back over it by default) before the next writes in from empty. What is where
// and when is in plan.ts; this file draws `frameAt(plan, t)`: each row of a line is the script font masked by a
// slanted, feathered edge that sits where the pen is. Over it: the ink just written is wet (brighter, settling), each
// word is a touch heavier where the pen came down, a light passes over the finished line, and a hero word gets a
// swash drawn under it by hand.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { TypeColours, Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, PEN_LOOK, optionsOf, type Options, type Pen } from './options';
import { SLANT, checked, edgeOf, frameAt, plan, swashOutline, wetOf, type PWord, type ScreenState } from './plan';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** Two #rgb / #rrggbb colours mixed (k = 0 gives a); anything else gives a, or b past halfway. */
const mix = (a: string, b: string, k: number): string => {
  const rgb = (c: string) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
    if (!m) return null;
    const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  };
  const [ca, cb] = [rgb(a), rgb(b)];
  if (!ca || !cb) return k < 0.5 ? a : b;
  return `rgb(${ca.map((v, i) => Math.round(v + (cb[i] - v) * clamp(k))).join(', ')})`;
};

type Palette = { word: string; hero: string; accent: string };

/** How thick each pen draws a swash at its thickest, as a share of the size. */
const SWASH: Record<Pen, number> = { ink: 0.075, hairline: 0.03, brush: 0.1, neon: 0.045, marker: 0.085 };
/** How much heavier a word is where the pen came down, as a share of the size, and how far along the word that reaches. */
const LANDING = { stroke: 0.02, reach: 0.34 };
/** How much brighter wet ink is: just written, and right behind the pen. */
const WET = { ink: 0.42, front: 0.6 };

/** The colour of a word at a moment: the pen's, the sustain's cycle, and the flash exit's turn to the accent. */
const wordColour = (st: ScreenState, hero: boolean, along: number, o: Options, pal: Palette, t: number): string => {
  let c = hero ? pal.hero : pal.word;
  // neon runs from the accent colour to the hero colour along the line
  if (o.pen === 'neon') c = hero ? pal.hero : mix(pal.accent, pal.hero, along * 0.8);
  if (o.sustain === 'cycle' && t >= st.screen.written) {
    const ring = [pal.word, pal.hero, pal.accent];
    c = ring[(Math.floor((t - st.screen.written) / 0.45) + (hero ? 1 : 0)) % 3];
  }
  return st.flash > 0 ? mix(c, pal.accent, st.flash) : c;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => checked(optionsOf(options)), [optionsKey]);
  const look = PEN_LOOK[o.pen];
  const fontName = o.font.trim() || look.font;
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(fontName, { weight: String(look.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, look.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, look.weight],
  );
  if (!p) return null;
  const live = frameAt(p, t);
  if (!live.length) return null;
  const pal = palette(colours, o);
  const cos = Math.cos((SLANT * Math.PI) / 180);
  const sin = Math.sin((SLANT * Math.PI) / 180);
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(st => {
        const s = st.screen;
        const size = s.size;
        const padX = size;
        const padY = size * 0.7;
        const H = size + 2 * padY;
        const feather = size * (o.pen === 'brush' ? 0.2 : 0.14);
        const breathe = o.sustain === 'glow' ? 0.5 + 0.5 * Math.sin(((t - s.from) * 2 * Math.PI) / 1.6) : 0;
        const exiting = t >= s.exitFrom;
        const lit = (c: string) => (o.pen === 'neon' ? mix(c, '#ffffff', 0.45) : c);
        const shadowOf = (c: string, wet: number) => {
          if (o.pen === 'neon') {
            const g = 1 + 0.6 * breathe + 0.3 * wet;
            return `0 0 ${(size * 0.04).toFixed(1)}px ${c}, 0 0 ${(size * 0.14 * g).toFixed(1)}px ${c}, 0 0 ${(size * 0.36 * g).toFixed(1)}px ${c}`;
          }
          // a soft shade under the letters keeps them readable on a busy picture; wet ink shines a little, and the
          // glow sustain adds a breathing halo
          const shade = `0 ${(size * 0.02).toFixed(1)}px ${(size * 0.07).toFixed(1)}px rgba(0, 0, 0, 0.55)`;
          const shine = wet > 0.02 ? `, 0 0 ${(size * 0.09).toFixed(1)}px rgba(255, 255, 255, ${(0.4 * wet).toFixed(3)})` : '';
          return `${shade}${shine}${o.sustain === 'glow' ? `, 0 0 ${(size * (0.1 + 0.14 * breathe)).toFixed(1)}px ${pal.accent}` : ''}`;
        };
        const strokeOf = (c: string, more = 0) => (look.stroke + more > 0 ? `${(size * (look.stroke + more)).toFixed(2)}px ${lit(c)}` : undefined);
        const face: React.CSSProperties = {
          position: 'absolute',
          left: padX,
          top: padY,
          // a script the font lacks falls back to the system's font, never to boxes
          fontFamily: `"${font.family}", sans-serif`,
          fontWeight: look.weight,
          fontSize: size,
          lineHeight: 1,
          whiteSpace: 'pre',
        };
        // the screen's own left and right, for the light that passes over it once it is written
        const left0 = Math.min(...s.rows.map(row => row.x)) + st.dx;
        const right0 = Math.max(...s.rows.map(row => row.x + row.w)) + st.dx;
        // the pen tip, then where it has just been
        const tipPath = st.tip ? [{ x: st.tip.x, y: st.tip.y }, ...st.tip.trail] : [];
        return (
          <div key={s.id} style={{ position: 'absolute', inset: 0, opacity: st.opacity }}>
            {o.ghost &&
              s.rows.map((row, ri) => (
                <div
                  key={`g${ri}`}
                  style={{
                    ...face,
                    left: row.x + st.dx,
                    top: row.y,
                    color: 'rgba(200, 200, 210, 0.22)',
                    WebkitTextStroke: look.stroke > 0 ? `${(size * look.stroke).toFixed(2)}px rgba(200, 200, 210, 0.22)` : undefined,
                  }}
                >
                  {row.text}
                </div>
              ))}
            {st.rows.map(({ row, back, front }) => {
              const left = row.x + st.dx - padX;
              const W = row.w + 2 * padX;
              // where a frame x sits along the slanted mask's gradient, at the height the pen's front is measured at
              const yRef = padY + size * 0.6;
              const L = W * cos + H * sin;
              const along = (x: number) => L / 2 + (x - left - W / 2) * cos + (yRef - H / 2) * sin;
              const b = along(back);
              const f = along(front);
              const mask = `linear-gradient(${90 + SLANT}deg, transparent ${(b - feather).toFixed(1)}px, #000 ${b.toFixed(1)}px, #000 ${f.toFixed(1)}px, transparent ${(f + feather).toFixed(1)}px)`;
              const ws = row.words.map(i => s.words[i]);
              const colourOf = (w: PWord) => wordColour(st, w.hero, (w.x - row.x) / Math.max(1, row.w), o, pal, t);
              const wetNow = (w: PWord) => (exiting ? 0 : wetOf(w, t));
              // wet ink: right behind the pen the letters are lit, as wet ink or a hot tube is
              const fresh = st.tip && s.rows[st.tip.row] === row && st.tip.strength > 0 ? st.tip.strength : 0;
              const freshMask = `linear-gradient(${90 + SLANT}deg, transparent ${(f - size * 0.5).toFixed(1)}px, #000 ${(f - size * 0.05).toFixed(1)}px, transparent ${(f + feather).toFixed(1)}px)`;
              // where the pen came down on each word, its stroke is a touch heavier
              const landings = ws
                .map(w => `radial-gradient(circle ${(size * LANDING.reach).toFixed(1)}px at ${(padX + w.x - row.x + size * 0.07).toFixed(1)}px ${(padY + size * 0.6).toFixed(1)}px, #000 0, #000 30%, transparent 100%)`)
                .join(', ');
              // the light that passes over the finished line: a slanted band crossing the whole screen
              const band = st.sheen === null ? null : along(left0 - size * 0.6 + st.sheen * (right0 - left0 + size * 1.2));
              const sheenMask =
                band === null ? '' : `linear-gradient(${90 + SLANT}deg, transparent ${(band - size * 0.55).toFixed(1)}px, #000 ${band.toFixed(1)}px, transparent ${(band + size * 0.55).toFixed(1)}px)`;
              return (
                <div
                  key={row.y}
                  style={{
                    position: 'absolute',
                    left,
                    top: row.y - padY,
                    width: W,
                    height: H,
                    WebkitMaskImage: mask,
                    maskImage: mask,
                  }}
                >
                  <div style={face}>
                    {ws.map((w, k) => {
                      const c = colourOf(w);
                      const wet = wetNow(w);
                      return (
                        <span key={k} style={{ color: mix(lit(c), '#ffffff', WET.ink * wet), textShadow: shadowOf(c, wet), WebkitTextStroke: strokeOf(c) }}>
                          {k ? ` ${w.text}` : w.text}
                        </span>
                      );
                    })}
                  </div>
                  <div style={{ ...face, WebkitMaskImage: landings, maskImage: landings, opacity: 0.9 }}>
                    {ws.map((w, k) => {
                      const c = colourOf(w);
                      return (
                        <span key={k} style={{ color: lit(c), WebkitTextStroke: strokeOf(c, LANDING.stroke) }}>
                          {k ? ` ${w.text}` : w.text}
                        </span>
                      );
                    })}
                  </div>
                  {fresh > 0 && (
                    <div style={{ ...face, color: '#ffffff', WebkitTextStroke: strokeOf('#ffffff'), opacity: WET.front * fresh, WebkitMaskImage: freshMask, maskImage: freshMask }}>{row.text}</div>
                  )}
                  {band !== null && st.sheen !== null && (
                    <div
                      style={{ ...face, color: '#ffffff', WebkitTextStroke: strokeOf('#ffffff'), opacity: 0.55 * Math.sin(Math.PI * st.sheen), WebkitMaskImage: sheenMask, maskImage: sheenMask }}
                    >
                      {row.text}
                    </div>
                  )}
                </div>
              );
            })}
            {st.swashes.length > 0 && (
              <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} width={1} height={1}>
                {st.swashes.map(({ swash, a, b }, i) => {
                  const outline = swashOutline(swash, size, size * SWASH[o.pen], a, b);
                  if (outline.length < 3) return null;
                  const c = wordColour(st, true, 1, o, pal, t);
                  return (
                    <path
                      key={i}
                      d={`M ${outline.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')} Z`}
                      fill={lit(c)}
                      strokeLinejoin="round"
                      stroke={lit(c)}
                      strokeWidth={size * 0.006}
                      style={{ filter: o.pen === 'neon' ? `drop-shadow(0 0 ${(size * 0.12).toFixed(1)}px ${c})` : `drop-shadow(0 ${(size * 0.02).toFixed(1)}px ${(size * 0.05).toFixed(1)}px rgba(0, 0, 0, 0.5))` }}
                    />
                  );
                })}
              </svg>
            )}
            {o.glint && st.tip && st.tip.strength > 0 && (
              <div style={{ position: 'absolute', inset: 0, opacity: st.tip.strength * (o.pen === 'neon' ? 1 : 0.9), mixBlendMode: 'screen' }}>
                {/* the glint the tip trails: where it has just been, thinner and fainter the further back */}
                <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} width={1} height={1}>
                  {tipPath.slice(1).map((to, i) => (
                    <line
                      key={i}
                      x1={tipPath[i].x}
                      y1={tipPath[i].y}
                      x2={to.x}
                      y2={to.y}
                      stroke={tipColour(o, pal)}
                      strokeWidth={size * 0.05 * (1 - i / tipPath.length)}
                      strokeOpacity={0.75 * (1 - i / tipPath.length)}
                      strokeLinecap="round"
                    />
                  ))}
                </svg>
                {/* the tip: a small bright point in a soft halo */}
                <div
                  style={{
                    position: 'absolute',
                    left: st.tip.x - size * 0.14,
                    top: st.tip.y - size * 0.14,
                    width: size * 0.28,
                    height: size * 0.28,
                    borderRadius: '50%',
                    background: `radial-gradient(circle, #ffffff 0, #ffffff 16%, ${tipColour(o, pal)} 34%, transparent 70%)`,
                  }}
                />
              </div>
            )}
          </div>
        );
      })}
    </RegionClip>
  );
};

/** The pen tip's colour round its white point. */
const tipColour = (o: Options, pal: Palette): string => (o.pen === 'neon' ? pal.accent : mix(pal.hero, '#ffffff', 0.5));

/** The colours: the video's, with the style's own where it gives none (a warm off-white ink, a gold hero). */
const palette = (colours: TypeColours | undefined, o: Options): Palette => ({
  word: colours?.word ?? (o.pen === 'neon' ? '#7fe8ff' : '#fff4e2'),
  hero: colours?.hero ?? (o.pen === 'neon' ? '#ff5ce1' : '#ffd36b'),
  accent: colours?.accent ?? (o.pen === 'neon' ? '#5ad8ff' : '#ff3d7f'),
});

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
