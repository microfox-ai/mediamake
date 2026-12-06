// picture-in-letters: huge stacked rows that are windows onto the picture. While rows are up the picture behind is
// dimmed (`picture`, from the same timing), and inside the letters a box of the picture (`inside.from`), fitted over
// the row set, shows a little lifted and blended 'screen' over a deep floor tint, with a thin light outline; the hero
// row is solid. A circle opening from the set's middle carries the same content and eases out onto the picture behind
// where the song leaves room. Everything about what is where and when is in timing.ts and plan.ts (drawAt); this file
// draws it for the current frame, as one SVG: the window letters are a mask over the floor and the copy. It reads
// nothing from the picture's pixels.
import React, { useId, useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { drawAt, edgeOf, pictureLayers, plan, REVEAL, STAND_IN_METRICS, type Copy, type Metrics } from './plan';
import { pictureOf, trusted } from './timing';

/** The hero row's colour when neither the option nor the video gives one: a warm red. */
const RED = '#ff4a36';
/** The words' colour for solid rows when the video gives none. */
const PAPER = '#f6f1e7';
/** How the picture lies over the floor tint inside the letters. */
const BLEND = 'screen';
/** The outline round a window letter and the circle's rim. */
const LIGHT = 'rgba(255,255,255,0.85)';

/** The font's heights, read from the page once it is loaded. */
const metricsOf = (family: string, weight: number): Metrics => {
  if (typeof document === 'undefined') return STAND_IN_METRICS;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return STAND_IN_METRICS;
  ctx.font = `${weight} 100px "${family}"`;
  const up = (s: string) => ctx.measureText(s).actualBoundingBoxAscent / 100;
  const down = (s: string) => ctx.measureText(s).actualBoundingBoxDescent / 100;
  const cap = up('HEXAMOB');
  const asc = Math.max(cap, up('bdfhklt'));
  const desc = down('gjpqy');
  return cap > 0.2 && cap < 1.5 ? { cap, asc, desc: Math.max(0, desc) } : STAND_IN_METRICS;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest, artwork }) => {
  const optionsKey = JSON.stringify(options);
  // as the plan takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const id = `pil${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const p = useMemo(() => {
    if (!ready) return null;
    const metrics = metricsOf(font.family, o.weight);
    return plan({ lines, region, options: o, manifest, fps, metrics, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) });
  }, [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family]);
  if (!p) return null;
  const d = drawAt(p, t, { width, height }, colours ?? {}, RED);
  if (!d || (!d.rows.length && !d.circle)) return null;
  const s = d.screen;
  const accent = d.accent;
  const paper = colours?.word || PAPER;
  const family = `"${font.family}", sans-serif`;
  const moveOf = (c: Copy) => `translate(${c.tx} ${c.ty}) scale(${c.scale})`;
  const lift = `brightness(${o.lift}) contrast(1.06)${o.mono ? ' grayscale(1)' : ''}`;
  type R = (typeof d.rows)[number]['row'];
  const text = (r: R, props: React.SVGProps<SVGTextElement>) => (
    <text
      x={r.x}
      y={r.baseline}
      fontFamily={family}
      fontWeight={o.weight}
      fontSize={r.size}
      textLength={r.w}
      lengthAdjust="spacingAndGlyphs"
      style={{ whiteSpace: 'pre' }}
      {...props}
    >
      {r.text}
    </text>
  );
  // the content of a window and of the circle: the floor tint, the copy of the picture blended over it
  const layers = pictureLayers(artwork, { width, height });
  const content = (c: Copy, floor: string) => (
    <g style={{ isolation: 'isolate' }}>
      <rect x={0} y={0} width={width} height={height} fill={floor} />
      {layers.length > 0 ? (
        // the plate and the cut-out subject over it, in the same box, lifted and blended over the floor as one picture
        <g transform={moveOf(c)} style={{ filter: lift, mixBlendMode: BLEND }}>
          {layers.map(l => (
            <image key={l.href} {...l} />
          ))}
        </g>
      ) : (
        // no picture to show: a two-colour fill that travels with the same move
        <rect x={-width} y={-height} width={3 * width} height={3 * height} fill={`url(#${id}-fill)`} transform={moveOf(c)} style={{ mixBlendMode: BLEND }} />
      )}
    </g>
  );
  // how much of a window row's picture shows (with reveal, it fades in once the row has landed)
  const shown = (r: R) => (o.reveal ? Math.min(1, Math.max(0, (t - r.appear - s.enter) / REVEAL)) : 1);
  const windows = d.rows.filter(({ row }) => !row.solid);
  const solids = d.rows.filter(({ row }) => row.solid);
  const c = d.circle;
  const hole = c ? <circle cx={c.cx} cy={c.cy} r={c.radius} fill="#000" /> : null;
  const floor = windows[0]?.floor?.css ?? c?.floor.css ?? 'transparent';
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <defs>
          <mask id={`${id}-win`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            {windows.map(({ row, strength }, i) => text(row, { key: i, fill: '#fff', fillOpacity: strength * shown(row) }))}
            {hole}
          </mask>
          <mask id={`${id}-out`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            <rect x={0} y={0} width={width} height={height} fill="#fff" />
            {hole}
          </mask>
          <clipPath id={`${id}-circle`}>{c && <circle cx={c.cx} cy={c.cy} r={c.radius} />}</clipPath>
          <linearGradient id={`${id}-fill`} gradientUnits="userSpaceOnUse" x1={0} y1={region.y} x2={0} y2={region.y + region.height}>
            <stop offset="0" stopColor={paper} />
            <stop offset="1" stopColor={accent} />
          </linearGradient>
        </defs>
        <g mask={`url(#${id}-out)`}>
          {/* a thin light outline round each window letter: its inner half lies under the picture */}
          {o.outline > 0 &&
            windows.map(({ row, strength }, i) =>
              text(row, { key: `o${i}`, fill: 'none', stroke: LIGHT, strokeWidth: 2 * o.outline * row.size, strokeLinejoin: 'round', opacity: strength }),
            )}
          {/* with reveal, a window row lands solid and the picture fades in through it */}
          {o.reveal && windows.map(({ row, strength }, i) => text(row, { key: `r${i}`, fill: paper, opacity: strength * (1 - shown(row)) }))}
        </g>
        {windows.length > 0 && <g mask={`url(#${id}-win)`}>{content(d.copy, floor)}</g>}
        <g mask={`url(#${id}-out)`}>
          {solids.map(({ row, strength }, i) => text(row, { key: `s${i}`, fill: row.accent ? accent : paper, opacity: strength }))}
        </g>
        {c && (
          <>
            {/* the circle: the windows' content (the same copy over the same floor), easing out at its end onto the picture behind */}
            <g clipPath={`url(#${id}-circle)`} opacity={c.strength}>
              {content(c.copy, c.floor.css)}
            </g>
            <circle cx={c.cx} cy={c.cy} r={c.radius} fill="none" stroke={LIGHT} strokeOpacity={c.strength} strokeWidth={Math.max(1.5, 0.004 * Math.min(region.width, region.height))} />
          </>
        )}
      </svg>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS, picture: pictureOf } satisfies Typokinetic<Options>;
