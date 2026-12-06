// doodle-punch: one heavy word at a time snaps in, and hand-drawn doodles scribble on round it and keep wobbling
// while it holds. Everything about what is where and when is in plan.ts and the doodles' shapes in doodles.ts; this
// file draws that for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { boiled, lengthOf, pathOf } from './doodles';
import { DEFAULTS, optionsOf, type Options } from './options';
import { coloursOf, driftAt, edgeOf, hitsOf, PASTELS, plan, popAt, resolve, unitsAt, type Doodle, type StylePlan, type Unit } from './plan';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const easeOutBack = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;

type Colours = ReturnType<typeof coloursOf>;

/** One doodle at song time t: drawn on, grown or floated in, wobbling at boil step `step`, rubbed out as its word leaves on its own. */
const DoodleView: React.FC<{
  d: Doodle;
  u: Unit;
  t: number;
  step: number;
  strength: number;
  colours: Colours;
}> = ({ d, u, t, step, strength, colours }) => {
  const a = clamp((t - d.start) / d.time);
  if (a <= 0) return null;
  const exit = Math.min(0.15, (u.to - u.from) / 3);
  const e = u.leaves ? clamp((t - (u.to - exit)) / exit) : 0;
  const [ox, oy] = driftAt(u, t);
  const cx = d.box.x + d.box.w / 2;
  const cy = d.box.y + d.box.h / 2;
  const amp = strength * Math.min(u.size * 0.03, Math.max(0.6, 0.022 * Math.min(Math.max(d.box.w, d.box.h), u.size * 1.4))) * (d.filled ? 0.4 : 1);
  const strokes = d.strokes.map((s, i) => boiled(s, d.seed + i, step, amp));
  const colour = d.tone >= 0 ? PASTELS[d.tone % PASTELS.length] : colours.doodle;

  let transform = `translate(${ox.toFixed(1)} ${oy.toFixed(1)})`;
  let opacity = 1;
  if (d.motion === 'bloom') {
    // grows as it is drawn, then breathes a little
    const g = (0.55 + 0.45 * easeOutBack(a)) * (1 + 0.035 * Math.sin(((t - d.start) / 1.3) * Math.PI * 2 + (d.seed % 7)));
    transform += ` translate(${cx} ${cy}) scale(${g.toFixed(3)}) translate(${-cx} ${-cy})`;
  }
  if (d.motion === 'float') {
    // floats in from outside along its way out, turning as it settles; shrinks away as its word leaves on its own
    const k = easeOut(a);
    const far = (1 - k) * u.size * 0.8;
    const turn = d.tilt + (1 - k) * (d.out[0] >= 0 ? 35 : -35);
    const g = 1 - easeOut(e);
    transform += ` translate(${(d.out[0] * far).toFixed(1)} ${(d.out[1] * far).toFixed(1)}) rotate(${turn.toFixed(1)} ${cx} ${cy}) translate(${cx} ${cy}) scale(${g.toFixed(3)}) translate(${-cx} ${-cy})`;
    opacity = clamp(a * 4);
    if (g <= 0.01) return null;
  }

  if (d.filled)
    return (
      <g transform={transform} opacity={opacity}>
        {strokes.map((s, i) => (
          <path key={i} d={pathOf(s, true)} fill={colour} stroke="#ffffff" strokeWidth={d.width} strokeLinejoin="round" />
        ))}
      </g>
    );

  // drawn on: the strokes share the pen's way in order; [lo, hi] of the whole is what shows
  const lens = strokes.map(lengthOf);
  const total = lens.reduce((s, l) => s + l, 0) || 1;
  const drawn = d.motion === 'float' ? 1 : easeOut(a);
  const hi = drawn * total;
  const lo = e * total;
  let at = 0;
  return (
    <g transform={transform} opacity={opacity}>
      {strokes.map((s, i) => {
        const L = lens[i] || 1;
        const from = clamp((lo - at) / L);
        const to = clamp((hi - at) / L);
        at += lens[i];
        if (to - from <= 0.001) return null;
        return (
          <path
            key={i}
            d={pathOf(s)}
            pathLength={1}
            fill="none"
            stroke={d.kind === 'ring' && d.tone < 0 ? colours.doodle : colour}
            strokeWidth={d.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={`${(to - from).toFixed(4)} 2`}
            strokeDashoffset={(-from).toFixed(4)}
          />
        );
      })}
    </g>
  );
};

/** The streaks that sweep across at song time t: each a short run of the pen racing along its path. */
const Streaks: React.FC<{ p: StylePlan; t: number; colour: string }> = ({ p, t, colour }) => (
  <>
    {p.streaks
      .filter(s => t >= s.from && t < s.to)
      .flatMap((s, i) => {
        const seg = 0.55;
        const head = ((t - s.from) / (s.to - s.from)) * (1 + seg);
        const lo = clamp(head - seg);
        const hi = clamp(head);
        if (hi - lo <= 0.001) return [];
        return s.strokes.map((st, j) => (
          <path
            key={`${i}-${j}`}
            d={pathOf(st)}
            pathLength={1}
            fill="none"
            stroke={colour}
            strokeWidth={s.widths[j]}
            strokeLinecap="round"
            strokeDasharray={`${(hi - lo).toFixed(4)} 2`}
            strokeDashoffset={(-lo).toFixed(4)}
          />
        ));
      })}
  </>
);

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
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
            measure: (text, size) => measure(text, font.family, size, 0, false, o.weight),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = unitsAt(p, t);
  const streaking = p.streaks.some(s => t >= s.from && t < s.to);
  if (!live.length && !streaking) return null;
  const cols = coloursOf(o, colours);
  // the doodles' wobble: a new drawing every `boil.every` frames
  const step = Math.floor((t * fps) / o.boil.every);
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {/* the streak runs under the words, so it never strikes one through */}
      <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} width={width} height={height}>
        <Streaks p={p} t={t} colour={cols.doodle} />
      </svg>
      {live.map(u => {
        const k = popAt(u, t);
        const [ox, oy] = driftAt(u, t);
        return (
          <div
            key={u.id}
            style={{
              position: 'absolute',
              left: u.cx + ox,
              top: u.cy + oy,
              width: 0,
              height: 0,
              transform: `rotate(${u.angle}deg) scale(${k.toFixed(4)})`,
            }}
          >
            {u.words.map((w, i) => (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left: w.dx,
                  top: w.dy,
                  height: u.size,
                  // a script the font lacks falls back to the system's font, never to boxes
                  fontFamily: `"${font.family}", sans-serif`,
                  fontWeight: o.weight,
                  fontSize: u.size,
                  lineHeight: `${u.size}px`,
                  whiteSpace: 'pre',
                  color: w.hero ? cols.hero : cols.word,
                  textShadow: `0 ${(u.size * 0.025).toFixed(1)}px ${(u.size * 0.08).toFixed(1)}px rgba(0, 0, 0, 0.45)`,
                }}
              >
                {w.text}
              </div>
            ))}
          </div>
        );
      })}
      <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} width={width} height={height}>
        {live.map(u => (
          <g key={u.id}>
            {u.doodles.map((d, i) => (
              <DoodleView key={i} d={d} u={u} t={t} step={step} strength={o.boil.strength} colours={cols} />
            ))}
          </g>
        ))}
      </svg>
    </RegionClip>
  );
};

export default {
  Scene,
  defaults: DEFAULTS,
  hits: (lines, options, manifest) => hitsOf(lines, options, manifest),
} satisfies Typokinetic<Options>;
