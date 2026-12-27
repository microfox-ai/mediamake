// ink-splash: a word or two at a time, painted on by a brush as it is sung. A mask with a ragged, bristled leading edge
// uncovers the brushed words, bristle streaks run ahead of the edge, the brush leaves a broad dry stroke under them
// (loaded where it lands, streaked and breaking up toward its tail), and the ink it flings lands round the words as
// heavy lobed blots with a fan of fine drops, then holds still. A ragged stroke wipes the unit off where the song
// leaves time. Everything about what is where and when is in plan.ts; this file draws `swashesAt`, `spatterAt`,
// `headsAt` and `piecesAt` for the frame, and gives the ink its material: the dry streaks, the blots' soft joins, the
// letters' rough edge, sumi's wash and gold's sheen.
import React, { useId, useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { hash } from '../random';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { BRUSHES, DEFAULTS, optionsOf, type Options } from './options';
import { coloursOf, edgeOf, headsAt, INK_BOX, KEYLINE, pictureOf, piecesAt, plan, spatterAt, swashesAt, trusted, type Pt, type Unit } from './plan';

const f1 = (v: number) => v.toFixed(1);
const f2 = (v: number) => v.toFixed(2);
const path = (pts: Pt[]) => `M${pts.map(q => `${f1(q.x)},${f1(q.y)}`).join('L')}Z`;
/** A closed outline drawn round (quadratic curves through the midpoints), so a blot reads as a lump of ink. */
const roundPath = (pts: Pt[]) => {
  const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const n = pts.length;
  const start = mid(pts[n - 1], pts[0]);
  let d = `M${f1(start.x)},${f1(start.y)}`;
  for (let k = 0; k < n; k++) {
    const m = mid(pts[k], pts[(k + 1) % n]);
    d += `Q${f1(pts[k].x)},${f1(pts[k].y)} ${f1(m.x)},${f1(m.y)}`;
  }
  return `${d}Z`;
};

/** A drop this small (in sizes) is drawn as it is: the blots' soft join would swallow it. */
const FINE = 0.026;
/** How far the blots' soft join reaches, in sizes: ink nearer than about twice this runs together. */
const JOIN = 0.011;
/** The stroke's bristles: how thick a streak is and how long, in sizes. */
const STREAK = { thick: 0.04, long: 1.3 };
/** The most the letters' edge is pushed about, in sizes (at rough 1). */
const ROUGH_EDGE = 0.05;
/** Gold's sheen: the shade, the ink, the light, across a unit from its top left to its bottom right. */
const SHEEN = ['#a9781f', '', '#fff2bd', '', '#a9781f'];

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the brush face loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(BRUSHES[o.brush], { weight: '400' });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  // several of these may be on one page (a list of cards): each keeps its own filters and masks
  const page = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, 400) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const pieces = piecesAt(p, t);
  const spots = spatterAt(p, t);
  const swashes = swashesAt(p, t);
  if (!pieces.length && !spots.length && !swashes.length) return null;
  const heads = headsAt(p, t);
  const c = coloursOf(o, colours);
  const unitOf = new Map(p.units.map((u, n) => [u.id, { u, n }] as const));
  const keyOf = new Map(p.units.flatMap(u => u.words.map((w, k) => [`${u.id}|${k}`, w.key] as const)));
  // the units with anything drawn on this frame: each gets its own material (its size sets every measure)
  const drawn = [...new Set([...pieces.map(d => d.unit), ...spots.map(s => s.unit), ...swashes.map(s => s.unit)])].flatMap(id => unitOf.get(id) ?? []);
  const id = (what: string, n: number) => `${page}-${what}-${n}`;
  const gold = o.ink === 'gold';
  const inkOf = (n: number) => (gold ? `url(#${id('sheen', n)})` : c.fill);
  // a script the brush face lacks (Telugu, Japanese) falls back to the system's face, never to boxes
  const family = `"${font.family}", sans-serif`;
  const materialOf = ({ u, n }: { u: Unit; n: number }) => {
    const size = Math.max(1, u.size);
    const seed = hash(u.id) % 997;
    const sw = u.swash;
    const widest = Math.max(1, ...u.words.flatMap(w => w.pieces.map(pc => pc.w)));
    return (
      <React.Fragment key={u.id}>
        {/* the blots' soft join: ink that lands close runs together, and every end is round */}
        <filter id={id('join', n)} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation={f2(JOIN * size)} result="soft" />
          <feColorMatrix in="soft" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -6.5" />
        </filter>
        {/* the stroke's edge and the bristles' ends, pushed about a little: never a ruled line */}
        <filter id={id('fray', n)} x="-10%" y="-60%" width="120%" height="220%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency={`${f2(1.2 / size)} ${f2(9 / size)}`} numOctaves={2} seed={seed} result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={f2(0.09 * size)} xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {sw && (
          <>
            {/* how much ink the brush still holds along the stroke: loaded where it lands, running dry toward its tail */}
            <linearGradient id={id('load', n)} gradientUnits="userSpaceOnUse" x1={f1(sw.xs[0])} y1="0" x2={f1(sw.xs[sw.xs.length - 1])} y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="1" />
              <stop offset="0.22" stopColor="#fff" stopOpacity="0.98" />
              <stop offset="0.6" stopColor="#fff" stopOpacity="0.76" />
              <stop offset="1" stopColor="#fff" stopOpacity="0.5" />
            </linearGradient>
            {/* the bristles: long thin streaks of noise; where the load is low only the strongest of them still mark */}
            <filter id={id('dry', n)} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency={`${(1 / (STREAK.long * size)).toFixed(4)} ${(1 / (STREAK.thick * size)).toFixed(4)}`} numOctaves={2} seed={seed + 7} result="noise" />
              <feColorMatrix in="noise" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.7 0 0 0 -0.35" result="bristles" />
              <feComposite in="SourceGraphic" in2="bristles" operator="arithmetic" k1="0" k2="1" k3="0.9" k4="-1" result="inked" />
              <feColorMatrix in="inked" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 12 0" />
            </filter>
            <mask id={id('streaks', n)} maskUnits="userSpaceOnUse" x={f1(sw.xs[0] - size)} y={f1(Math.min(...sw.top) - size)} width={f1(sw.xs[sw.xs.length - 1] - sw.xs[0] + 2 * size)} height={f1(Math.max(...sw.foot) - Math.min(...sw.top) + 2 * size)}>
              <rect
                x={f1(sw.xs[0] - size)}
                y={f1(Math.min(...sw.top) - size)}
                width={f1(sw.xs[sw.xs.length - 1] - sw.xs[0] + 2 * size)}
                height={f1(Math.max(...sw.foot) - Math.min(...sw.top) + 2 * size)}
                fill={`url(#${id('load', n)})`}
                filter={`url(#${id('dry', n)})`}
              />
            </mask>
          </>
        )}
        {/* the letters' edge, as a brush leaves it: a little rough. In the word's own space, wide enough for its swashes */}
        {o.rough > 0 && (
          <filter id={id('edge', n)} filterUnits="userSpaceOnUse" x={f1(-size)} y={f1(-size)} width={f1(widest + 2 * size)} height={f1(3 * size)} colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency={f2(14 / size)} numOctaves={2} seed={seed + 3} result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale={f2(o.rough * ROUGH_EDGE * size)} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        )}
        {gold && (
          <linearGradient id={id('sheen', n)} gradientUnits="userSpaceOnUse" x1={f1(u.block.x - 0.4 * size)} y1={f1(u.block.y)} x2={f1(u.block.x + u.block.w + 0.4 * size)} y2={f1(u.block.y + u.block.h + 0.6 * size)}>
            {SHEEN.map((stop, k) => (
              <stop key={k} offset={k / (SHEEN.length - 1)} stopColor={stop || c.fill} />
            ))}
          </linearGradient>
        )}
      </React.Fragment>
    );
  };
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {/* the stroke under the words, the ink round them and the brush head's bristles, in one layer under the words */}
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <defs>{drawn.map(materialOf)}</defs>
        {swashes.map(sw => {
          const at = unitOf.get(sw.unit);
          if (!at) return null;
          const line = 0.018 * at.u.size;
          return (
            // a dry-brush swipe: frayed at its edge, cut into bristle streaks that thin out toward its tail
            <g key={`s${sw.unit}`} mask={`url(#${id('streaks', at.n)})`}>
              <path d={path(sw.pts)} fill={inkOf(at.n)} stroke={c.edge} strokeWidth={f2(line)} paintOrder="stroke" strokeLinejoin="round" filter={`url(#${id('fray', at.n)})`} />
            </g>
          );
        })}
        {drawn.map(({ u, n }) => {
          const mine = spots.filter(s => s.unit === u.id);
          if (!mine.length) return null;
          const size = u.size;
          const line = 0.018 * size;
          const blots = mine.filter(s => s.kind === 'blot');
          const outlineOf = (s: (typeof mine)[number], grown = 1) => roundPath(s.outline.map(q => ({ x: s.x + q.x * s.scale * grown, y: s.y + q.y * s.scale * grown })));
          const drops = blots.flatMap(s => s.drops.map(d => ({ x: s.x + (d.x - s.x) * s.scale, y: s.y + (d.y - s.y) * s.scale, r: d.r * s.scale })));
          const heavy = drops.filter(d => d.r >= FINE * size);
          const fine = [...drops.filter(d => d.r < FINE * size), ...mine.filter(s => s.kind === 'speck').map(s => ({ x: s.x, y: s.y, r: s.r * s.scale }))];
          // the lumps of ink and their heavier drops, once in the edge colour (a hair bigger) and once in the ink
          const lumps = (fill: string, stroke?: string) => (
            <g filter={`url(#${id('join', n)})`} fill={fill} stroke={stroke} strokeWidth={stroke ? f2(2 * line) : undefined} strokeLinejoin="round">
              {blots.map((s, i) => (
                <path key={i} d={outlineOf(s)} />
              ))}
              {heavy.map((d, i) => (
                <circle key={`d${i}`} cx={f1(d.x)} cy={f1(d.y)} r={f2(d.r)} />
              ))}
            </g>
          );
          return (
            <g key={`i${u.id}`}>
              {/* sumi: the ink bleeds into the paper round each blot, a soft grey wash */}
              {o.ink === 'sumi' && (
                <g opacity={0.26} fill={c.fill} style={{ filter: `blur(${f2(0.07 * size)}px)` }}>
                  {blots.map((s, i) => (
                    <path key={i} d={outlineOf(s, 1.3)} />
                  ))}
                </g>
              )}
              {lumps(c.edge, c.edge)}
              {lumps(inkOf(n))}
              {/* the fine spray, as it is */}
              {fine.map((d, i) => (
                <circle key={`f${i}`} cx={f1(d.x)} cy={f1(d.y)} r={f2(d.r)} fill={c.fill} />
              ))}
            </g>
          );
        })}
        {heads.map((h, i) => (
          // a bristle is the ink of the word it paints: the key word's in the key colour
          <path key={`h${i}`} d={path(h.pts)} fill={keyOf.get(`${h.unit}|${h.word}`) ? c.key : c.fill} opacity={0.92} />
        ))}
      </svg>
      {pieces.map(d => {
        const key = d.role === 'key';
        const line = KEYLINE * d.size;
        const at = unitOf.get(d.unit);
        const box: React.CSSProperties = {
          position: 'absolute',
          left: d.x,
          top: d.y,
          width: d.w,
          height: d.h,
          fontFamily: family,
          fontWeight: 400,
          fontSize: d.size,
          lineHeight: 1,
          whiteSpace: 'pre',
          filter: o.rough > 0 && at ? `url(#${id('edge', at.n)})` : undefined,
          clipPath: d.clip ? `polygon(${d.clip.map(q => `${f1(q.x - d.x)}px ${f1(q.y - d.y)}px`).join(', ')})` : undefined,
        };
        // the keyline lies under the ink (stroke painted first), so the letters hold on any picture
        const keyline = { WebkitTextStroke: `${f2(2 * line)}px ${key ? c.keyEdge : c.edge}`, paintOrder: 'stroke fill' } as React.CSSProperties;
        const name = `${d.unit}-${d.word}-${d.x.toFixed(0)}-${d.y.toFixed(0)}`;
        if (gold && !key) {
          // the letters' swashes, ascenders and descenders reach past their box (INK_BOX): the sheen is painted on a
          // box grown to hold them, the letters kept where they are
          const pad = { left: (0.05 - INK_BOX.left) * d.size, top: (0.05 - INK_BOX.top) * d.size, right: (0.05 + INK_BOX.right) * d.size, foot: (INK_BOX.foot - 1 + 0.05) * d.size };
          return (
            // gold: the keyline on its own, then the letters filled with the sheen
            <React.Fragment key={name}>
              <div style={{ ...box, ...keyline, color: c.edge }}>{d.text}</div>
              <div
                style={{
                  ...box,
                  boxSizing: 'content-box',
                  left: d.x - pad.left,
                  top: d.y - pad.top,
                  padding: `${f1(pad.top)}px ${f1(pad.right)}px ${f1(pad.foot)}px ${f1(pad.left)}px`,
                  clipPath: d.clip ? `polygon(${d.clip.map(q => `${f1(q.x - d.x + pad.left)}px ${f1(q.y - d.y + pad.top)}px`).join(', ')})` : undefined,
                  color: 'transparent',
                  backgroundImage: `linear-gradient(112deg, ${SHEEN.map((stop, k) => `${stop || c.fill} ${Math.round((k / (SHEEN.length - 1)) * 100)}%`).join(', ')})`,
                  WebkitBackgroundClip: 'text',
                  backgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                {d.text}
              </div>
            </React.Fragment>
          );
        }
        return (
          <div key={name} style={{ ...box, ...keyline, color: key ? c.key : c.fill }}>
            {d.text}
          </div>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS, picture: pictureOf } satisfies Typokinetic<Options>;
