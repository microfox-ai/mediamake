// peel-off: letters as stickers lying on the picture, a phrase at a time, the block lying back a little. Everything
// about what is where and when is in plan.ts (and the fold's geometry in fold.ts); this file draws each letter of the
// frame in one SVG a phrase: its shadow and face, and where a fold lifts part of it, the face cut along the fold and
// the flap (that part mirrored over the fold, in the sticker's back colour, lighter near the bend) over its own shadow.
import React, { useId, useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { clipHalf, cornersOf, mirrorMatrix, pieces, type Pt } from './fold';
import { DEFAULTS, optionsOf, type Options, type Underside } from './options';
import { edgeOf, letterAt, plan, RIM, settle, unitsAt, type Letter, type LetterPose, type StylePlan, type Unit } from './plan';

/** The sticker's own colour when the video gives none, and the key colour of a marked word. */
export const STICKER = '#ef3e36';
export const KEY = '#ffc531';
/** The rim: light round a coloured or dark sticker, dark round a near-white one. */
export const RIM_LIGHT = '#fbf7ee';
export const RIM_DARK = '#1c1b20';
/** The back colours: a shade of the sticker's colour, near black, or brown paper. */
export const BACKS: Record<Exclude<Underside, 'shade'>, string> = { black: '#17171a', kraft: '#b89a6a' };
/** How dark the shade is (its share of black), and how much lighter the back is along the bend. */
export const SHADE = 0.55;
const BEND_LIGHT = 0.3;
/** The flap's edge: its back colour this far toward the rim, so the fold reads on a dark picture. */
const EDGE = 0.45;
/** The sticker's shadow on the picture: its strength and offset (sizes); a lifted flap's shadow reaches further. */
const SHADOW = 0.32;
const SHADOW_OFFSET: Pt = [0.025, 0.045];
const FLAP_SHADOW = 0.3;

const hexOf = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
const toHex = (rgb: number[]) => `#${rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
/** A colour mixed toward another by k (0 to 1). */
export const mix = (a: string, b: string, k: number): string => {
  const x = hexOf(a);
  const y = hexOf(b);
  if (!x || !y) return k > 0.5 ? b : a;
  return toHex(x.map((v, i) => v + (y[i] - v) * k));
};
/** A colour's relative luminance (WCAG), 0 to 1; 0.5 for a colour it cannot read. */
export const luminance = (c: string): number => {
  const x = hexOf(c);
  if (!x) return 0.5;
  const [r, g, b] = x.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The rim for a sticker colour. */
export const rimFor = (fill: string) => (luminance(fill) > 0.75 ? RIM_DARK : RIM_LIGHT);
/** The back colour for a sticker colour and the underside option. */
export const backFor = (fill: string, underside: Underside) => (underside === 'shade' ? mix(hexOf(fill) ? fill : '#808080', '#000000', SHADE) : BACKS[underside]);

const points = (poly: Pt[]) => poly.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ');

type Paint = { family: string; weight: number; fill: string; hero: string; rim: string; underside: Underside };

/** One letter: its shadow and face, and where it is folded, the face cut along the fold and the flap over its shadow. */
const Sticker: React.FC<{ l: Letter; pose: LetterPose; size: number; id: string; paint: Paint }> = ({ l, pose, size, id, paint }) => {
  const fill = l.hero ? paint.hero : paint.fill;
  const rim = l.hero ? rimFor(paint.hero) : paint.rim;
  const back = backFor(fill, paint.underside);
  const text = (props: React.SVGProps<SVGTextElement>) => (
    <text
      x={l.box.x}
      y={l.baseline}
      fontFamily={`"${paint.family}", sans-serif`}
      fontWeight={paint.weight}
      fontSize={size}
      strokeLinejoin="round"
      paintOrder="stroke"
      {...props}
    >
      {l.ch}
    </text>
  );
  const shadow = (clip?: string) => (
    <g transform={`translate(${SHADOW_OFFSET[0] * size} ${SHADOW_OFFSET[1] * size})`} opacity={SHADOW}>
      {text({ fill: '#000', stroke: '#000', strokeWidth: RIM * size * 1.5, clipPath: clip })}
    </g>
  );
  if (!pose.fold) return <g>{shadow()}{text({ fill, stroke: rim, strokeWidth: RIM * size })}</g>;
  const f = pose.fold;
  const { hidden } = pieces(l.sticker, f);
  // the face is everything on the far side of the fold, reaching past the sticker's box so no stroke of ink is lost
  const g = 0.5 * size;
  const face = clipHalf(cornersOf({ x: l.sticker.x - g, y: l.sticker.y - g, w: l.sticker.w + 2 * g, h: l.sticker.h + 2 * g }), f, 'far');
  const m = mirrorMatrix(f);
  const reach = (0.03 + 0.14 * pose.lift) * size;
  const bend: Pt = [f.c[0] + f.n[0] * f.d, f.c[1] + f.n[1] * f.d];
  return (
    <g>
      <defs>
        <clipPath id={`${id}f`}>
          <polygon points={points(face)} />
        </clipPath>
        <clipPath id={`${id}h`}>
          <polygon points={points(hidden)} />
        </clipPath>
        <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1={bend[0]} y1={bend[1]} x2={f.c[0]} y2={f.c[1]}>
          <stop offset="0" stopColor={mix(back, '#ffffff', BEND_LIGHT)} />
          <stop offset="1" stopColor={back} />
        </linearGradient>
      </defs>
      {face.length > 2 && shadow(`url(#${id}f)`)}
      {face.length > 2 && text({ fill, stroke: rim, strokeWidth: RIM * size, clipPath: `url(#${id}f)` })}
      {hidden.length > 2 && pose.flap > 0 && (
        <g opacity={pose.flap}>
          <g transform={`translate(${reach * 0.55} ${reach})`} opacity={FLAP_SHADOW}>
            <g transform={`matrix(${m.join(' ')})`}>{text({ fill: '#000', stroke: '#000', strokeWidth: RIM * size * 1.5, clipPath: `url(#${id}h)` })}</g>
          </g>
          <g transform={`matrix(${m.join(' ')})`}>{text({ fill: `url(#${id}g)`, stroke: mix(back, rim, EDGE), strokeWidth: RIM * size, clipPath: `url(#${id}h)` })}</g>
        </g>
      )}
    </g>
  );
};

/** One phrase: its letters in one SVG, the block tilted back round its bottom edge. */
const Phrase: React.FC<{ p: StylePlan; u: Unit; t: number; id: string; paint: Paint; width: number; height: number }> = ({ p, u, t, id, paint, width, height }) => (
  <div
    style={{
      position: 'absolute',
      left: 0,
      top: 0,
      width,
      height,
      transformOrigin: `${u.ox}px ${u.oy}px`,
      transform: u.tilt > 0 ? `perspective(${p.perspective}px) rotateX(${u.tilt}deg)` : undefined,
    }}
  >
    <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
      {u.letters.map((l, m) => {
        const pose = letterAt(p, u, m, t);
        return pose ? <Sticker key={m} l={l} pose={pose} size={u.size} id={`${id}-${u.index}-${m}`} paint={paint} /> : null;
      })}
    </svg>
  </div>
);

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind, an unknown choice or one out of range gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => settle(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const rawId = useId();
  const id = `po${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = unitsAt(p, t);
  if (!live.length) return null;
  const fill = colours?.word ?? STICKER;
  const hero = colours?.hero && colours.hero.trim().toLowerCase() !== fill.trim().toLowerCase() ? colours.hero : KEY;
  const paint: Paint = { family: font.family, weight: o.weight, fill, hero, rim: rimFor(fill), underside: o.underside };
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {live.map(u => (
        <Phrase key={u.id} p={p} u={u} t={t} id={id} paint={paint} width={width} height={height} />
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
