// jigsaw-cluster: each line builds word by word into a tight block of words of very different sizes, locked
// together like a jigsaw, some turned sideways; the block holds, steps a little, and clears as the next one builds.
// Everything about what is where and when is in plan.ts (and the packing in pack.ts); this file draws the plan.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { LyricLine, Manifest } from '../../kit/manifest';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, heroFontOf, hitsOf, plan, trusted, wordsAt, type Drawn, type Face } from './plan';

/** The hero words' colour when the video gives neither a hero colour nor an accent: a warm yellow, never the words' white. */
const HERO = '#ffcc33';

/** Where a face's capitals sit: their height and the font's ascent and descent, shares of the size (read once from the page). */
type Metrics = { cap: number; ascent: number; descent: number };
const metricsCache = new Map<string, Metrics>();
const metricsOf = (family: string, weight: number): Metrics => {
  const key = `${family}|${weight}`;
  const known = metricsCache.get(key);
  if (known) return known;
  let m: Metrics = { cap: 0.7, ascent: 0.92, descent: 0.25 };
  if (typeof document !== 'undefined') {
    const ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.font = `${weight} 100px "${family}", sans-serif`;
      const t = ctx.measureText('HBDE');
      if (t.actualBoundingBoxAscent > 0 && t.fontBoundingBoxAscent > 0) m = { cap: t.actualBoundingBoxAscent / 100, ascent: t.fontBoundingBoxAscent / 100, descent: t.fontBoundingBoxDescent / 100 };
    }
  }
  metricsCache.set(key, m);
  return m;
};

type Look = {
  o: Options;
  families: Record<Face, string>;
  weights: Record<Face, number>;
  metrics: Record<Face, Metrics>;
  word: string;
  hero: string;
  accent: string;
};

/** A text safe in an element id. */
const idOf = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_');

const Word: React.FC<{ d: Drawn; look: Look; id: string }> = ({ d, look, id }) => {
  const { cell: c, state: s } = d;
  const { o } = look;
  const turned = c.rot !== 0;
  const len = turned ? c.h : c.w;
  const thick = turned ? c.w : c.h;
  const face = c.face;
  const m = look.metrics[face];
  // capitals centred in the cell; lower case centred from its ascenders to its descenders
  const lower = o.caps === 'none' || (o.caps === 'hero' && !c.hero);
  const baseline = thick / 2 + (lower ? (m.cap - 0.22) / 2 : m.cap / 2) * c.size;
  const heroLook = c.hero ? o.hero : 'none';
  const colour = d.flash ? look.accent : c.hero ? look.hero : look.word;
  const outline = heroLook === 'outline' && !d.flash;
  const glowPx = (o.glow > 0 ? o.glow * 0.22 : 0) * c.size + (d.flash ? c.size * 0.2 : 0);
  const blur = s.blur;
  const filterId = `${id}-smear`;
  return (
    <>
      {blur > 0.4 ? (
        <svg width={0} height={0} style={{ position: 'absolute' }}>
          <filter id={filterId} x="-50%" y="-20%" width="200%" height="140%">
            <feGaussianBlur stdDeviation={`${(blur / 2).toFixed(1)} 0`} />
          </filter>
        </svg>
      ) : null}
      <div
        style={{
          position: 'absolute',
          left: c.x + c.w / 2 - len / 2,
          top: c.y + c.h / 2 - thick / 2,
          width: len,
          height: thick,
          transform: `rotate(${c.rot}deg) translateX(${s.dx.toFixed(2)}px) scale(${s.sx.toFixed(4)}, ${s.sy.toFixed(4)})`,
          transformOrigin: '50% 50%',
          opacity: s.opacity,
          filter: blur > 0.4 ? `url(#${filterId})` : undefined,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: baseline - m.ascent * c.size,
            // a script the font lacks falls back to the system's font, never to boxes
            fontFamily: `"${look.families[face]}", sans-serif`,
            fontWeight: look.weights[face],
            fontSize: c.size,
            // the line box is exactly the font's ascent and descent, so its baseline is `ascent` below its top
            lineHeight: `${((m.ascent + m.descent) * c.size).toFixed(2)}px`,
            whiteSpace: 'pre',
            color: outline ? 'transparent' : colour,
            WebkitTextStroke: outline ? `${Math.max(1.5, c.size * 0.035).toFixed(2)}px ${colour}` : undefined,
            // an outline glows from its stroke only (a text shadow would fill the letters)
            textShadow: outline ? undefined : glowPx > 0.5 ? `0 0 ${glowPx.toFixed(1)}px ${colour}` : '0 0.03em 0.12em rgba(0,0,0,0.35)',
            filter: outline && glowPx > 0.5 ? `drop-shadow(0 0 ${(glowPx * 0.6).toFixed(1)}px ${colour})` : undefined,
          }}
        >
          {c.text}
        </div>
      </div>
    </>
  );
};

/** A thin rule beside a sideways word (on the side away from the reading), drawn on as the word comes in. */
const Rule: React.FC<{ d: Drawn; colour: string }> = ({ d, colour }) => {
  const c = d.cell;
  const u = Math.min(1, d.state.opacity);
  const w = Math.max(2, c.size * 0.03);
  const gap = c.w * 0.1;
  return (
    <div
      style={{
        position: 'absolute',
        left: c.rot === 90 ? c.x - gap - w : c.x + c.w + gap,
        top: c.y,
        width: w,
        height: c.h * u,
        background: colour,
        opacity: 0.85 * d.state.opacity,
      }}
    />
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const heroName = heroFontOf(o);
  const heroWeight = heroName === o.font && !o.heroFont.trim() ? o.weight : o.heroWeight;
  // both faces load once per page; the render waits for them before anything is measured
  const wordFont = loadGoogleFont(o.font, { weight: String(o.weight) });
  const heroFont = loadGoogleFont(heroName, { weight: String(heroWeight) });
  const both = useMemo(() => Promise.all([wordFont.ready, heroFont.ready]), [wordFont, heroFont]);
  const ready = useFontsReady(both);
  const { fps, width: frameW, height: frameH } = useVideoConfig();
  const t = useSongTime();
  const families = useMemo(() => ({ word: wordFont.family, hero: heroFont.family }), [wordFont.family, heroFont.family]);
  const weights = useMemo(() => ({ word: o.weight, hero: heroWeight }), [o.weight, heroWeight]);
  const p = useMemo(
    () =>
      ready
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            measure: (text, size) => measure(text, families.word, size, 0, false, weights.word),
            measureFace: (face, text, size) => measure(text, families[face], size, 0, false, weights[face]),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, families, weights],
  );
  if (!p) return null;
  const drawn = wordsAt(p, t);
  if (!drawn.length) return null;
  const word = o.colour.word || colours?.word || '#ffffff';
  // hero words are set off in colour even when the video gives no hero colour: its accent, else a warm yellow
  const hero = o.colour.hero || colours?.hero || colours?.accent || HERO;
  const accent = o.colour.accent || colours?.accent || hero;
  const look: Look = {
    o,
    families,
    weights,
    metrics: { word: metricsOf(families.word, weights.word), hero: metricsOf(families.hero, weights.hero) },
    word,
    hero,
    accent,
  };
  // one layer a block: its turn and its whip; a circle wipe clips it
  const blocks = [...new Set(drawn.map(d => d.block))];
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {blocks.map(b => {
        const own = drawn.filter(d => d.block === b);
        const { tilt, ox, radius } = own[0];
        const circle = radius !== Infinity;
        return (
          <React.Fragment key={b.id}>
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: frameW,
                height: frameH,
                transform: `translateX(${ox.toFixed(1)}px) rotate(${tilt.toFixed(3)}deg)`,
                transformOrigin: `${b.cx}px ${b.cy}px`,
                clipPath: circle ? `circle(${Math.max(0, radius).toFixed(1)}px at ${b.cx}px ${b.cy}px)` : undefined,
              }}
            >
              {o.rule ? own.filter(d => d.cell.rot !== 0).map(d => <Rule key={`r${d.cell.index}`} d={d} colour={d.flash ? accent : word} />) : null}
              {own.map(d => (
                <Word key={d.cell.index} d={d} look={look} id={`jigsaw-${idOf(b.id)}-${d.cell.index}`} />
              ))}
            </div>
            {circle ? (
              <svg style={{ position: 'absolute', left: 0, top: 0, width: frameW, height: frameH, overflow: 'visible' }}>
                <circle cx={b.cx} cy={b.cy} r={Math.max(0, radius)} fill="none" stroke={accent} strokeWidth={Math.max(3, radius * 0.04)} opacity={0.9} />
              </svg>
            ) : null}
          </React.Fragment>
        );
      })}
    </RegionClip>
  );
};

const hits = (lines: LyricLine[], options: Options, manifest: Manifest) =>
  hitsOf(
    plan({
      lines,
      region: { x: 0, y: 0, width: 1920, height: 1080 },
      options: trusted(optionsOf(options)),
      manifest,
      fps: 30,
      // only the times matter here, and they do not depend on the words' widths
      measure: (text, size) => [...text].length * size * 0.55,
    }),
  );

export default { Scene, defaults: DEFAULTS, hits } satisfies Typokinetic<Options>;
