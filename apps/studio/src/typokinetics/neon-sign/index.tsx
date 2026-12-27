// neon-sign: a lyric line at a time lit as a neon sign in the middle of the region. Everything about what is where and
// when is in plan.ts; this file draws the plan at the frame, inside the region. A lit letter is a tube: a thin
// white-hot line inside coloured glass, a tight glow close round it and a wide faint bloom (text-shadow), over a soft
// dark shadow of the letter itself so it reads on a bright picture too; an unlit letter is a thin, faint outline of
// glass. No background is drawn.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import { hash, rng } from '../random';
import type { Typokinetic, TypokineticProps, TypeColours } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { ACCENT, driftAt, edgeOf, headAt, levelAt, PALETTE, plan, signAt, sparksAt, sweepAt, trusted, TUBE, type Sign, type StylePlan } from './plan';

/** The face of each tube kind: a single-line neon face, or a bold face drawn as its outline. */
const FONTS = { tube: { family: 'Tilt Neon', weight: 400 }, outline: { family: 'Rubik', weight: 700 } } as const;

const hex = (c: string): [number, number, number] | null => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
/** `a` mixed toward `b` by k (0 to 1); a colour that is not a hex code is taken as it is. */
const mix = (a: string, b: string, k: number): string => {
  const x = hex(a);
  const y = hex(b);
  if (!x || !y) return a;
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
};
const alpha = (c: string, a: number): string => {
  const x = hex(c);
  return x ? `rgba(${x.join(',')},${a.toFixed(3)})` : c;
};
/** How far a colour is from another, roughly (0 the same). */
const distance = (a: string, b: string) => {
  const x = hex(a);
  const y = hex(b);
  return x && y ? Math.hypot(...x.map((v, i) => v - y[i])) : 999;
};
/** Whether a colour is too pale to glow as a tube (white words make a white sign). */
const pale = (c: string) => {
  const x = hex(c);
  return !!x && Math.max(...x) - Math.min(...x) < 60;
};

/** The two tube colours: the options', else the video's (accent, hero), else the neon defaults. */
const tubesOf = (o: Options, colours?: TypeColours): { tube: string; accent: string } => {
  const fromVideo = (c?: string) => (c && hex(c) && !pale(c) ? c : undefined);
  const tube = hex(o.tube.colour) ? o.tube.colour : (fromVideo(colours?.accent) ?? TUBE);
  let accent = hex(o.accent.colour) ? o.accent.colour : (fromVideo(colours?.hero) ?? ACCENT);
  if (distance(accent, tube) < 90) accent = distance(tube, ACCENT) < 90 ? PALETTE[2] : ACCENT;
  return { tube, accent };
};

/** The coloured glass of a tube: a stroke this wide (in sizes of the type) over the letter's edge. Half of it lies inside the letter, so the hot core left bare is a thin line. */
const GLASS = 0.055;
/** An unlit tube: an outline of glass this thin. */
const UNLIT = 0.012;

/**
 * The glow of a lit tube letter, tight to the tube: its colour hard against it, a close halo, then a wide bloom so
 * faint it only tints what is behind, over a soft dark shadow of the letter. `g` is the glow option (it widens the
 * halo and the bloom), `shimmer` a few percent either side of 1.
 */
const glowOf = (colour: string, size: number, g: number, level: number, shimmer: number): string => {
  const layers: string[] = [];
  const a = (k: number) => Math.min(1, k * level * shimmer);
  if (g > 0 && level > 0) {
    layers.push(`0 0 ${(0.03 * size).toFixed(1)}px ${alpha(colour, a(1))}`);
    layers.push(`0 0 ${(0.08 * size * g).toFixed(1)}px ${alpha(colour, a(0.85))}`);
    layers.push(`0 0 ${(0.2 * size * g).toFixed(1)}px ${alpha(colour, a(0.5))}`);
    layers.push(`0 0 ${(0.5 * size * g).toFixed(1)}px ${alpha(colour, a(0.24))}`);
  }
  // the dark under the glow: a soft shadow of the letters themselves, so the sign reads on a bright picture
  layers.push(`0 0 ${(0.1 * size).toFixed(1)}px rgba(0,0,0,0.5)`);
  return layers.join(', ');
};

/**
 * One drawing of a sign's rows. A neon tube is coloured glass with a near-white hot line inside it and a coloured
 * glow round it. The tube face, in one pass: the letter filled near white (the hot core) and stroked in its colour
 * over its edge (the glass, which covers the fill's rim, so the core is a thin line), with its glow and a dark shadow
 * under it. The outline face: a blurred dark outline (for a bright picture), two blurred thick coloured outlines (the
 * bloom, which keeps each letter's own colour and stays hollow), the coloured outline (the glass) and a thin
 * near-white outline in it (the hot core): a hollow double-line tube, nothing filled. An unlit letter, in either
 * face, is a thin outline of pale glass.
 */
type Pass = 'dark' | 'wide' | 'near' | 'glass' | 'core';
const Rows: React.FC<{ p: StylePlan; s: Sign; t: number; family: string; weight: number; tube: string; accent: string; pass: Pass; breath: number; shimmer: number }> = ({
  p,
  s,
  t,
  family,
  weight,
  tube,
  accent,
  pass,
  breath,
  shimmer,
}) => {
  const o = p.o;
  const outline = o.face === 'outline';
  const byRow = new Map<number, Map<number, number>>();
  s.letters.forEach((l, i) => {
    if (!byRow.has(l.row)) byRow.set(l.row, new Map());
    byRow.get(l.row)!.set(l.at, i);
  });
  // an unlit tube is thin: it is given twice the option's strength, so the default still shows on a dark picture
  const ghost = Math.min(1, 2.2 * o.ghost);
  const g = o.glow * breath;
  const blur = pass === 'wide' ? 0.2 * s.size * g : pass === 'near' ? 0.06 * s.size * g : pass === 'dark' ? 0.08 * s.size : 0;
  if ((pass === 'wide' || pass === 'near') && blur < 0.3) return null;
  const px = (k: number) => `${(k * s.size).toFixed(2)}px`;
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', filter: blur ? `blur(${blur.toFixed(1)}px)` : undefined }}>
      {s.rows.map((row, r) => (
        <div
          key={r}
          style={{
            position: 'absolute',
            left: row.x,
            top: row.y,
            // a script the font lacks falls back to the system's font, never to boxes
            fontFamily: `"${family}", sans-serif`,
            fontWeight: weight,
            fontSize: s.size,
            lineHeight: 1,
            whiteSpace: 'pre',
            color: 'transparent',
          }}
        >
          {[...row.text].map((ch, at) => {
            const li = byRow.get(r)?.get(at);
            if (li === undefined) return <span key={at}>{ch}</span>;
            const L = s.letters[li];
            const level = levelAt(p, s, li, t);
            const colour = L.accent && s.accented ? accent : tube;
            const hot = mix(colour, '#ffffff', 0.9);
            // an unlit tube: pale glass with a little of its colour
            const unlit = mix(colour, '#aab0bb', 0.8);
            // the glass: its colour as lit as the letter is, dark glass as it dips
            const glass = mix(mix(colour, '#1c1c1c', 0.7), colour, level);
            let style: React.CSSProperties = {};
            if (pass === 'dark') style = level > 0.001 ? { WebkitTextStroke: `${px(0.14)} rgba(0,0,0,0.5)` } : {};
            else if (pass === 'wide' || pass === 'near') style = level > 0.001 ? { WebkitTextStroke: `${px(pass === 'wide' ? 0.1 : 0.06)} ${alpha(colour, level)}` } : {};
            else if (pass === 'core') style = level > 0.001 ? { WebkitTextStroke: `${px(0.016)} ${alpha(hot, level)}` } : {};
            else if (level <= 0.001) style = ghost > 0 ? { WebkitTextStroke: `${px(UNLIT)} ${alpha(unlit, ghost)}` } : {};
            else
              style = outline
                ? { WebkitTextStroke: `${px(0.05)} ${glass}` }
                : // the hot core is the fill; the glass is stroked over its rim (a stroke is drawn after the fill)
                  { color: alpha(hot, level), WebkitTextStroke: `${px(GLASS)} ${glass}`, textShadow: glowOf(colour, s.size, g, level, shimmer) };
            return (
              <span key={at} style={style}>
                {ch}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

const PASSES: Record<'tube' | 'outline', Pass[]> = { tube: ['glass'], outline: ['dark', 'wide', 'near', 'glass', 'core'] };

const Letters: React.FC<{ p: StylePlan; s: Sign; t: number; family: string; weight: number; tube: string; accent: string }> = props => {
  const { p, s, t } = props;
  // a slow breathing of the glow's reach, its phase from the sign
  const breath = 1 + 0.06 * Math.sin(((t - s.from) / 2.4) * Math.PI * 2 + (s.hue + s.letters.length) * 0.7);
  // and a very faint shimmer of its brightness, a few percent, new each frame: a tube's hum, never a strobe
  const shimmer = 1 + (rng(hash(`${p.o.seed}|${s.id}|shimmer|${Math.floor(t * p.fps + 1e-6)}`))() - 0.5) * 0.08;
  return (
    <>
      {PASSES[p.o.face].map(pass => (
        <Rows key={pass} {...props} pass={pass} breath={breath} shimmer={shimmer} />
      ))}
    </>
  );
};

/** A small white-hot flare at a point: the trace's head, or the sweep's hot spot. */
const Flare: React.FC<{ x: number; y: number; d: number; tube: string }> = ({ x, y, d, tube }) => (
  <div
    style={{
      position: 'absolute',
      left: x - d / 2,
      top: y - d / 2,
      width: d,
      height: d,
      borderRadius: '50%',
      background: `radial-gradient(circle, #ffffff 0, #ffffff 12%, ${alpha(tube, 0.85)} 30%, ${alpha(tube, 0)} 70%)`,
    }}
  />
);

/** The trace's head, where the word being lit is lit up to. */
const Head: React.FC<{ p: StylePlan; s: Sign; t: number; tube: string }> = ({ p, s, t, tube }) => {
  const h = headAt(p, s, t);
  if (!h) return null;
  const w = s.placed[h.word];
  return <Flare x={w.x + h.k * w.w} y={w.y + s.size * 0.5} d={s.size * 0.55} tube={tube} />;
};

/** The sweep's hot spot, travelling along the rows in reading order through the hold. */
const Sweep: React.FC<{ p: StylePlan; s: Sign; t: number; tube: string }> = ({ p, s, t, tube }) => {
  const k = sweepAt(p, s, t);
  if (k === null) return null;
  const total = s.rows.reduce((a, row) => a + row.w, 0);
  let left = k * total;
  let at = { x: s.rows[0].x, y: s.rows[0].y };
  for (const row of s.rows) {
    at = { x: row.x + Math.min(left, row.w), y: row.y };
    if (left <= row.w) break;
    left -= row.w;
  }
  return <Flare x={at.x} y={at.y + s.size * 0.55} d={s.size * 0.7} tube={tube} />;
};

/** Sparks: short bright zigzags running along a word's baseline, each smaller than a letter. */
const Sparks: React.FC<{ p: StylePlan; s: Sign; t: number; tube: string }> = ({ p, s, t, tube }) => {
  const live = sparksAt(p, s, t);
  if (!live.length) return null;
  return (
    <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} width={1} height={1}>
      {live.map(({ spark, k }, i) => {
        const w = s.placed[spark.word];
        const r = rng(spark.seed + Math.floor(k * spark.frames));
        const len = 0.3 * s.size;
        const x = w.x + w.w * clamp01(spark.x0 + spark.dir * 0.25 * k);
        // on the baseline or the top of the small letters, where most letters have a stroke
        const y = w.y + s.size * (r() < 0.6 ? 0.78 : 0.4);
        const pts = Array.from({ length: 5 }, (_, j) => `${(x + (j - 2) * (len / 4)).toFixed(1)},${(y + (r() - 0.5) * 0.16 * s.size).toFixed(1)}`).join(' ');
        return (
          <g key={i} opacity={1 - 0.5 * k}>
            <polyline points={pts} fill="none" stroke={alpha(mix(tube, '#ffffff', 0.3), 0.85)} strokeWidth={0.07 * s.size} strokeLinecap="round" strokeLinejoin="round" />
            <polyline points={pts} fill="none" stroke="#ffffff" strokeWidth={0.025 * s.size} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      })}
    </svg>
  );
};
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const face = FONTS[o.face];
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(face.family, { weight: String(face.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, face.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, face.weight],
  );
  const tubes = useMemo(() => tubesOf(o, colours), [o, colours?.accent, colours?.hero]);
  if (!p) return null;
  const s = signAt(p, t);
  if (!s) return null;
  const tube = o.tube.cycle ? PALETTE[s.hue % PALETTE.length] : tubes.tube;
  const accent = distance(tubes.accent, tube) < 90 ? (distance(tube, ACCENT) < 90 ? PALETTE[2] : ACCENT) : tubes.accent;
  // the reflection's mirror line, just under the last row
  const yM = s.rows[s.rows.length - 1].y + s.size * 1.06;
  const letters = <Letters p={p} s={s} t={t} family={font.family} weight={face.weight} tube={tube} accent={accent} />;
  const dx = driftAt(s, t);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', transform: dx ? `translateX(${dx.toFixed(2)}px)` : undefined }}>
        {o.reflection && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              // mirrored about the line just under the sign, dim, blurred, fading away from the line
              transformOrigin: `0 ${yM.toFixed(1)}px`,
              transform: 'scaleY(-1)',
              opacity: 0.3,
              filter: `blur(${(0.025 * s.size).toFixed(1)}px)`,
              WebkitMaskImage: `linear-gradient(to bottom, transparent 0, transparent ${(yM - 0.75 * s.size).toFixed(0)}px, #000 ${yM.toFixed(0)}px)`,
              maskImage: `linear-gradient(to bottom, transparent 0, transparent ${(yM - 0.75 * s.size).toFixed(0)}px, #000 ${yM.toFixed(0)}px)`,
            }}
          >
            {letters}
          </div>
        )}
        {letters}
        <Head p={p} s={s} t={t} tube={tube} />
        <Sweep p={p} s={s} t={t} tube={tube} />
        {o.crackle && <Sparks p={p} s={s} t={t} tube={tube} />}
      </div>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
