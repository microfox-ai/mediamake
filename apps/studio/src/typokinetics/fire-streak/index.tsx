// fire-streak: a word at a time (two or three in one or two rows where the singing is fast), big and centred in tall
// condensed capitals whose own face is hot (light at the feet, the fire's core, a hotter tone at the top) with a thin dark
// edge, and fire round it: a bed of flame along its top edges with tongues that rise, sway and break away, sparks and an
// ember glow under it; or a ragged glowing burn that eats it in and out, radial streaks fanning out from it, or a long
// shadow fanning down from it. Everything about what is where and when is in plan.ts; this file draws the plan at the
// frame as SVG. Each screen has at most one SVG filter, on one group: the flames' noise and shake, or the streaks' or
// shadow's blur; the burn is plain shapes; the heat round the letters is a CSS drop shadow.
import React, { useId, useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, FACE, optionsOf, type Options } from './options';
import {
  BASE,
  BED,
  burnAt,
  copiesAt,
  copyBlurOf,
  edgeOf,
  emberAt,
  faceStops,
  fireAt,
  flameAt,
  heatAt,
  paletteOf,
  plan,
  posesAt,
  RIM,
  smoulderAt,
  sparksAt,
  tonguesAt,
  trusted,
  type Piece,
  type Pt,
  type Tongue,
  type Unit,
} from './plan';

const path = (outlines: Pt[][]) => outlines.map(pts => `M ${pts.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')} Z`).join(' ');

/** A tongue's three layers, outside in: how wide and tall each is beside the whole tongue, and where on the fire's colours it sits (0 the hot core, 1 the deep edge). */
const LAYERS = [
  { wide: 1, tall: 1, heat: 0.8 },
  { wide: 0.68, tall: 0.78, heat: 0.38 },
  { wide: 0.38, tall: 0.52, heat: 0.04 },
];

/**
 * A tongue as a closed curve: a foot on the letters, a belly a third of the way up, a tip that leans. Breaking away, its
 * foot closes into a rounded drop.
 */
const tonguePath = (g: Tongue, wide: number, tall: number): string => {
  const yb = g.y - g.lift;
  const h = g.h * tall;
  const foot = (g.w / 2) * wide * (1 - g.pinch);
  const belly = (g.w / 2) * wide * (1 - 0.3 * g.pinch);
  const tx = g.x + g.lean * tall;
  const n = (v: number) => v.toFixed(1);
  return [
    `M ${n(g.x - foot)} ${n(yb)}`,
    `C ${n(g.x - belly * 1.25)} ${n(yb - 0.26 * h)} ${n(g.x - belly * 0.85 + g.lean * 0.3)} ${n(yb - 0.62 * h)} ${n(tx)} ${n(yb - h)}`,
    `C ${n(g.x + belly * 0.5 + g.lean * 0.55)} ${n(yb - 0.6 * h)} ${n(g.x + belly * 1.25)} ${n(yb - 0.28 * h)} ${n(g.x + foot)} ${n(yb)}`,
    `Q ${n(g.x)} ${n(yb + belly * 0.7 * g.pinch)} ${n(g.x - foot)} ${n(yb)} Z`,
  ].join(' ');
};

/** A colour as rgba at a strength. */
const rgba = (hex: string, alpha: number) => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(FACE.family, { weight: String(FACE.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  // ids unique to this instance, so two parts on one screen never share a filter, mask or clip
  const uid = useId().replace(/[^a-z0-9]/gi, '');
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, FACE.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const poses = posesAt(p, t);
  if (!poses.length) return null;
  const pal = paletteOf(p);
  const stops = faceStops(pal);
  const family = `"${font.family}", sans-serif`;
  const texts = (u: Unit, props: React.SVGProps<SVGTextElement> = {}, dx = 0, dy = 0) =>
    u.words.flatMap((w, k) =>
      w.pieces.map((pc: Piece, i) => (
        <text key={`${k}-${i}`} x={pc.x + dx} y={pc.y + BASE * pc.size + dy} fontFamily={family} fontWeight={FACE.weight} fontSize={pc.size} style={{ whiteSpace: 'pre' }} {...props}>
          {pc.text}
        </text>
      )),
    );
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {poses.map(pose => {
          const u = pose.unit;
          const id = `fs${uid}-${u.id.replace(/[^a-z0-9]/gi, '')}`;
          const cx = u.block.x + u.block.w / 2;
          const cy = u.block.y + u.block.h / 2;
          const flame = flameAt(p, pose, t);
          const tongues = tonguesAt(p, pose, t);
          const sparks = sparksAt(p, pose, t);
          const ember = emberAt(p, pose, t);
          const heat = heatAt(p, pose, t);
          const copies = copiesAt(p, pose, t);
          const burn = burnAt(p, pose, t);
          const smoulder = smoulderAt(p, pose, t);
          const r = u.reach;
          const big = { x: r.x - u.size, y: r.y - u.size, width: r.w + 2 * u.size, height: r.h + 2 * u.size };
          return (
            <g key={u.id} opacity={pose.opacity} transform={pose.scale !== 1 ? `translate(${cx} ${cy}) scale(${pose.scale}) translate(${-cx} ${-cy})` : undefined}>
              <defs>
                {/* the letters' own heat: light at the feet, the fire's core, a hotter tone at the top (each piece its own) */}
                <linearGradient id={`${id}-face`} x1="0" y1="0" x2="0" y2="1">
                  {stops.map(stop => (
                    <stop key={stop.at} offset={stop.at} stopColor={stop.colour} />
                  ))}
                </linearGradient>
                {ember && (
                  <radialGradient id={`${id}-ember`}>
                    <stop offset="0" stopColor={pal.mid} stopOpacity={0.85} />
                    <stop offset="0.45" stopColor={ember.colour} stopOpacity={0.45} />
                    <stop offset="1" stopColor={ember.colour} stopOpacity={0} />
                  </radialGradient>
                )}
                {flame && (
                  <filter id={`${id}-flame`} x="-25%" y="-40%" width="150%" height="180%" colorInterpolationFilters="sRGB">
                    <feTurbulence type="fractalNoise" baseFrequency={`${flame.noise[0]} ${flame.noise[1]}`} numOctaves={3} seed={u.seed % 997} result="noise" />
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale={1.1 * flame.shake} xChannelSelector="R" yChannelSelector="G" result="shaken" />
                    <feGaussianBlur in="shaken" stdDeviation={flame.soften} />
                  </filter>
                )}
                {copies.length > 0 && (
                  <filter id={`${id}-blur`} x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation={copyBlurOf(p, u)} />
                  </filter>
                )}
                {burn && (
                  <>
                    <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" {...big}>
                      <rect {...big} fill={burn.kind === 'in' ? '#000' : '#fff'} />
                      <path d={path(burn.edges)} fill={burn.kind === 'in' ? '#fff' : '#000'} />
                    </mask>
                    <clipPath id={`${id}-letters`}>{texts(u)}</clipPath>
                    <mask id={`${id}-near`} maskUnits="userSpaceOnUse" {...big}>
                      <g fill="#fff" stroke="#fff" strokeWidth={2 * burn.fringe} strokeLinejoin="round">
                        {texts(u)}
                      </g>
                    </mask>
                  </>
                )}
                {smoulder && (
                  <filter id={`${id}-glow`} x="-30%" y="-40%" width="160%" height="180%">
                    <feGaussianBlur stdDeviation={smoulder.blur} />
                  </filter>
                )}
              </defs>
              <g mask={burn ? `url(#${id}-mask)` : undefined}>
                {/* the ember glow: a soft pool of heat on the baseline, under everything */}
                {ember && ember.opacity > 0.01 && <ellipse cx={ember.cx} cy={ember.cy} rx={ember.rx} ry={ember.ry} fill={`url(#${id}-ember)`} opacity={ember.opacity} />}
                {/* the flames: a bed of fire along the letters' tops (copies of the word stacked up from its top edge, hot
                    near it, deep above) and tongues that rise out of it, sway and break away, each in three layers (deep
                    outside, hot core); all shaken by rising noise (the noise is drawn in a space moved up with the time,
                    so the words stay put) */}
                {flame && flame.height > 0.5 && (
                  <g transform={`translate(0 ${-flame.scroll})`}>
                    <g filter={`url(#${id}-flame)`} opacity={flame.opacity}>
                      <g transform={`translate(0 ${flame.scroll})`}>
                        {Array.from({ length: flame.copies + 1 }, (_, i) => flame.copies - i).map(k => (
                          <g key={k} fill={fireAt(pal, k / flame.copies)} stroke={fireAt(pal, k / flame.copies)} strokeWidth={flame.stroke} strokeLinejoin="round" opacity={1 - k / (flame.copies + 1.5)}>
                            {texts(u, {}, 0, (-k * BED * flame.height) / flame.copies)}
                          </g>
                        ))}
                        {LAYERS.map((layer, i) => (
                          <g key={`t${i}`} fill={fireAt(pal, layer.heat)}>
                            {tongues.map((g, n) => g.alpha > 0.01 && <path key={n} d={tonguePath(g, layer.wide, layer.tall)} opacity={g.alpha} />)}
                          </g>
                        ))}
                      </g>
                    </g>
                  </g>
                )}
                {/* the streaks or the long shadow: copies scaled out from the word, far to near, under one blur */}
                {copies.length > 0 && (
                  <g filter={`url(#${id}-blur)`}>
                    {copies.map((c, i) => (
                      <g key={i} transform={`translate(${c.cx} ${c.cy}) scale(${c.sx} ${c.sy}) translate(${-c.cx} ${-c.cy})`} fill={c.colour} opacity={c.alpha}>
                        {texts(u)}
                      </g>
                    ))}
                  </g>
                )}
                {/* the burn style's smoulder: a soft hot glow round the letters, under their rim */}
                {smoulder && smoulder.opacity > 0.01 && (
                  <g filter={`url(#${id}-glow)`} opacity={smoulder.opacity}>
                    <g fill={smoulder.outer} stroke={smoulder.outer} strokeWidth={2 * (RIM * u.size + smoulder.width)} strokeLinejoin="round">
                      {texts(u)}
                    </g>
                    <g fill={smoulder.colour} stroke={smoulder.colour} strokeWidth={2 * (RIM * u.size + 0.45 * smoulder.width)} strokeLinejoin="round">
                      {texts(u)}
                    </g>
                  </g>
                )}
                {/* the word: a hot face with a thin dark edge, solid and sharp; round it a tight dark halo (it holds the
                    letters on a bright picture and is not seen on a dark one) and the fire's warm glow */}
                <g
                  fill={`url(#${id}-face)`}
                  stroke={pal.rim}
                  strokeWidth={2 * RIM * u.size}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  style={{
                    filter: [
                      `drop-shadow(0 0 ${heat.halo.toFixed(1)}px ${rgba(pal.rim, 0.7)})`,
                      ...(heat.strength > 0.01 ? [`drop-shadow(0 0 ${heat.near.toFixed(1)}px ${rgba(heat.hot, 0.75 * heat.strength)})`, `drop-shadow(0 0 ${heat.far.toFixed(1)}px ${rgba(heat.deep, 0.6 * heat.strength)})`] : []),
                    ].join(' '),
                  }}
                >
                  {texts(u)}
                </g>
                {/* the sparks: small hot points rising off the word, each with a faint halo of its own */}
                {sparks.map(
                  (spark, i) =>
                    spark.alpha > 0.02 && (
                      <g key={`s${i}`} opacity={spark.alpha} fill={spark.colour}>
                        <circle cx={spark.x} cy={spark.y} r={spark.r * 2.6} opacity={0.25} />
                        <circle cx={spark.x} cy={spark.y} r={spark.r} />
                      </g>
                    ),
                )}
                {/* the burn's glowing edge: deep to hot bands beside the ragged edge, solid on the letters and fainter in a
                    fringe hugging them (never off in the empty picture) */}
                {burn &&
                  [`url(#${id}-near)`, null].map(near => (
                    <g key={near ?? 'on'} mask={near ?? undefined} clipPath={near ? undefined : `url(#${id}-letters)`} opacity={near ? 0.55 : 1}>
                      {[2, 1, 0].map(i => (
                        <path key={i} d={path(burn.edges) + ' ' + path(burn.bands[i].outline)} fill={burn.bands[i].colour} fillRule="evenodd" />
                      ))}
                    </g>
                  ))}
              </g>
            </g>
          );
        })}
      </svg>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
