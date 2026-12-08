// fire-streak: a word at a time (two or three in one or two rows where the singing is fast), big and centred in tall
// condensed capitals with a plain light face and a dark rim, and fire round it: flames licking up from its top edges, a
// ragged glowing burn that eats it in and out, radial streaks fanning out from it, or a long shadow fanning down from it.
// Everything about what is where and when is in plan.ts; this file draws the plan at the frame as SVG. Each screen has at
// most one filter, on one group: the flames' noise and shake, or the streaks' or shadow's blur; the burn is plain shapes.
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
  burnAt,
  copiesAt,
  copyBlurOf,
  edgeOf,
  fireAt,
  flameAt,
  paletteOf,
  plan,
  posesAt,
  RIM,
  smoulderAt,
  trusted,
  type Piece,
  type Pt,
  type Unit,
} from './plan';

const path = (outlines: Pt[][]) => outlines.map(pts => `M ${pts.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')} Z`).join(' ');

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
          const copies = copiesAt(p, pose, t);
          const burn = burnAt(p, pose, t);
          const smoulder = smoulderAt(p, pose, t);
          const r = u.reach;
          const big = { x: r.x - u.size, y: r.y - u.size, width: r.w + 2 * u.size, height: r.h + 2 * u.size };
          return (
            <g key={u.id} opacity={pose.opacity} transform={pose.scale !== 1 ? `translate(${cx} ${cy}) scale(${pose.scale}) translate(${-cx} ${-cy})` : undefined}>
              <defs>
                {flame && (
                  <filter id={`${id}-flame`} x="-25%" y="-40%" width="150%" height="180%" colorInterpolationFilters="sRGB">
                    <feTurbulence type="fractalNoise" baseFrequency={`${flame.noise[0]} ${flame.noise[1]}`} numOctaves={2} seed={u.seed % 997} result="noise" />
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale={2 * flame.shake} xChannelSelector="R" yChannelSelector="G" result="shaken" />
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
                {/* the flames: copies of the word stacked up from its top edge, hot near it, deep at their tips, shaken by
                    rising noise (the noise is drawn in a space moved up with the time, so the words stay put) */}
                {flame && flame.height > 0.5 && (
                  <g transform={`translate(0 ${-flame.scroll})`}>
                    <g filter={`url(#${id}-flame)`} opacity={flame.opacity}>
                      <g transform={`translate(0 ${flame.scroll})`}>
                        {Array.from({ length: flame.copies + 1 }, (_, i) => flame.copies - i).map(k => (
                          <g key={k} fill={fireAt(pal, k / flame.copies)} stroke={fireAt(pal, k / flame.copies)} strokeWidth={flame.stroke} strokeLinejoin="round" opacity={1 - k / (flame.copies + 1.5)}>
                            {texts(u, {}, 0, (-k * flame.height) / flame.copies)}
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
                {/* the word: one plain face with a dark rim, solid and sharp */}
                <g fill={pal.face} stroke={pal.rim} strokeWidth={2 * RIM * u.size} strokeLinejoin="round" paintOrder="stroke">
                  {texts(u)}
                </g>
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
