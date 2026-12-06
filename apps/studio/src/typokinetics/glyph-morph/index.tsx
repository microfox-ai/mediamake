// glyph-morph: one giant letter at a time turns into shapes (it is sliced and shifted, cut into bars, eroded into dots
// and regrown, ringed with contours, extruded, striped) beside a small caption of the lyric that stays put. What is
// where and when, and how each shape is set at a moment, is plan.ts; this file draws it: the letter as SVG text of the
// style's font, cut by clip paths and masks (no morph library, no filter), and the caption as rows of text.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { BANDS, captionAt, dotsOf, edgeOf, lookAt, markedAt, PALETTE, plan, resolve, type Look } from './plan';

/** A colour mixed toward black by `k` (0 to 1), from a #rgb or #rrggbb colour (any other colour is kept as it is). */
const darker = (colour: string, k: number): string => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour.trim());
  if (!m) return colour;
  const hex = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  const n = parseInt(hex, 16);
  const f = (v: number) => Math.round(v * (1 - k));
  return `rgb(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
};

const Giant: React.FC<{ look: Look; family: string; weight: number; colour: string; second: string }> = ({ look, family, weight, colour, second }) => {
  const { width, height } = useVideoConfig();
  const g = look.glyph;
  const id = `gm-${g.id}-${g.seed.toString(36)}`;
  const size = g.size;
  // the capital's middle on the letter's centre
  const base = g.cy + 0.36 * size;
  const letter = (key: string, extra: React.SVGProps<SVGTextElement>) => (
    <text key={key} x={g.cx} y={base} textAnchor="middle" fontFamily={`"${family}", sans-serif`} fontWeight={weight} fontSize={size} {...extra}>
      {g.text}
    </text>
  );
  const box = { x: g.cx - size, y: g.cy - 0.62 * size, width: 2 * size, height: 1.24 * size };
  const dots = look.erosion > 0.001 ? dotsOf(g, look.erosion) : null;
  const depth = look.shadow * size * 0.008;
  const ringStep = size * 0.03;
  const ringShift = (look.phase * size * 0.02) % (2 * ringStep);
  const stripe = size * 0.085;
  const bandH = (1.1 * size) / BANDS;
  const bandTop = g.cy - 0.55 * size;
  return (
    <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
      <defs>
        <clipPath id={`${id}-clip`}>{letter('c', {})}</clipPath>
        {look.rings > 0.01 && (
          <mask id={`${id}-rings`} maskUnits="userSpaceOnUse" {...box}>
            {letter('f', { fill: '#fff' })}
            {Array.from({ length: 7 }, (_, i) => 7 - i).map(k => {
              const w = 2 * (k * ringStep - ringShift);
              return w > 0 ? letter(`r${k}`, { fill: 'none', stroke: k % 2 ? '#000' : '#fff', strokeWidth: w, strokeLinejoin: 'round' }) : null;
            })}
          </mask>
        )}
        {look.stripes > 0.01 && (
          <pattern id={`${id}-stripes`} patternUnits="userSpaceOnUse" width={stripe} height={stripe} patternTransform={`rotate(${(30 + look.phase * 20).toFixed(2)})`}>
            <rect width={stripe / 2} height={stripe} fill={second} />
          </pattern>
        )}
        {dots && (
          <mask id={`${id}-dots`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            {dots.map((d, i) =>
              g.square ? <rect key={i} x={d.x - d.r} y={d.y - d.r} width={2 * d.r} height={2 * d.r} fill="#fff" /> : <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#fff" />,
            )}
          </mask>
        )}
        {look.bands &&
          look.bands.dx.map((_, i) => {
            const h = bandH * (1 - look.bands!.thin);
            return (
              <clipPath key={i} id={`${id}-b${i}`}>
                <rect x={box.x - size} y={bandTop + i * bandH + (bandH - h) / 2} width={box.width + 2 * size} height={Math.max(0, h)} />
              </clipPath>
            );
          })}
        <g id={`${id}-in`}>
          {look.shadow > 0.01 && Array.from({ length: 12 }, (_, i) => 12 - i).map(k => letter(`s${k}`, { fill: second, transform: `translate(${k * depth}, ${k * depth})` }))}
          {letter('main', {
            fill: colour,
            fillOpacity: (1 - 0.9 * look.outline) * (1 - look.rings),
            stroke: look.outline > 0.01 ? colour : undefined,
            strokeWidth: size * 0.022 * look.outline,
          })}
          {look.rings > 0.01 && (
            <g clipPath={`url(#${id}-clip)`}>
              <rect {...box} fill={colour} mask={`url(#${id}-rings)`} opacity={look.rings} />
            </g>
          )}
          {look.stripes > 0.01 && (
            <g clipPath={`url(#${id}-clip)`}>
              <rect {...box} fill={`url(#${id}-stripes)`} opacity={look.stripes} />
            </g>
          )}
        </g>
      </defs>
      <g opacity={look.opacity} mask={dots ? `url(#${id}-dots)` : undefined}>
        {look.bands ? (
          look.bands.dx.map((dx, i) => (
            <g key={i} transform={`translate(${dx.toFixed(2)}, 0)`}>
              <g clipPath={`url(#${id}-b${i})`}>
                <use href={`#${id}-in`} />
              </g>
            </g>
          ))
        ) : (
          <use href={`#${id}-in`} />
        )}
      </g>
    </svg>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
  // both fonts load once per page; the render waits for them before anything is measured
  const giant = loadGoogleFont(o.font, { weight: String(o.weight) });
  const cap = loadGoogleFont(o.caption.font, { weight: String(o.caption.weight) });
  const both = useMemo(() => Promise.all([giant.ready, cap.ready]), [giant.ready, cap.ready]);
  const ready = useFontsReady(both);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan(
            { lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, cap.family, size, 0, false, o.caption.weight) },
            // the giant letter is measured in its own font
            (text, size) => measure(text, giant.family, size, 0, false, o.weight),
          )
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, giant.family, cap.family],
  );
  if (!p) return null;
  const look = lookAt(p, t);
  const caption = captionAt(p, t);
  if (!look && !caption) return null;
  const palette = o.palette === 'video' ? [colours?.accent ?? colours?.hero ?? PALETTE.orange[0]] : PALETTE[o.palette];
  const colourOf = (k: number) => palette[k % palette.length];
  const colour = look ? colourOf(look.glyph.colour) : PALETTE.orange[0];
  const second = palette.length > 1 ? colourOf((look?.glyph.colour ?? 0) + 1) : darker(colour, 0.5);
  const marked = markedAt(p, t);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {look && <Giant look={look} family={giant.family} weight={o.weight} colour={colour} second={second} />}
      {caption &&
        caption.screen.rows.map((r, i) => (
          <div
            key={`${caption.screen.id}-${i}`}
            style={{
              position: 'absolute',
              left: r.x,
              top: r.y + caption.dy,
              // a script the font lacks falls back to the system's font, never to boxes
              fontFamily: `"${cap.family}", sans-serif`,
              fontWeight: o.caption.weight,
              fontSize: caption.screen.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: colours?.word ?? '#ffffff',
              opacity: caption.opacity,
            }}
          >
            {r.words.map((n, k) => (
              <span key={n} style={look && marked.has(n) ? { color: colour } : undefined}>
                {(k ? ' ' : '') + caption.screen.words[n].text}
              </span>
            ))}
          </div>
        ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
