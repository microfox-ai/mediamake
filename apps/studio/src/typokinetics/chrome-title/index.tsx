// chrome-title: a word at a time (two to four stacked where the singing is fast), big and centred, in heavy letters of a
// material (chrome, gold, stone or ice): a banded metal gradient on the face, a bevel of offset copies (a dark rim, a light
// top-left edge, a dark bottom-right edge, a short extrusion) and a light band that sweeps across, clipped to the letters.
// Everything about what is where and when is in plan.ts; this file draws the plan at the frame, as SVG, with no filter
// but a blur while a screen arrives or leaves.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, FACE_FONTS, SCRIPT_FONT, optionsOf, type Options } from './options';
import { BAND_PEAK, BEVEL, edgeOf, faceStops, keyOf, materialOf, plan, posesAt, trusted, type Material, type Piece, type Unit, type UnitPose } from './plan';

/** A colour between two hex colours. */
const mix = (a: string, b: string, k: number) => {
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return b;
  const p = (s: string) => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
};

/** Where a piece's baseline sits under its text box, and the top of its capitals, in sizes. */
const BASE = 0.82;
const CAP = 0.72;

const ChromePiece: React.FC<{ id: string; pc: Piece; family: string; weight: number; mat: Material; keyColour: string | null; band: number | null; shade: number; unit: Unit; grainId: string | null; grainOpacity: number }> = ({
  id,
  pc,
  family,
  weight,
  mat,
  keyColour,
  band,
  shade,
  unit,
  grainId,
  grainOpacity,
}) => {
  const s = pc.size;
  const base = pc.y + BASE * s;
  const text = (dx: number, dy: number, props: React.SVGProps<SVGTextElement>, key?: string) => (
    <text key={key} x={pc.x + dx} y={base + dy} fontFamily={`"${family}", sans-serif`} fontWeight={weight} fontSize={s} style={{ whiteSpace: 'pre' }} {...props}>
      {pc.text}
    </text>
  );
  const d = BEVEL.depth * s;
  const L = BEVEL.layers;
  const e = BEVEL.edge * s;
  const stops = faceStops(mat, keyColour);
  // the band: a slanted stripe of light crossing the screen's block from left to right
  const b = unit.block;
  const bandX = band === null ? 0 : b.x - 0.6 * unit.size + band * (b.w + 1.2 * unit.size);
  const bandW = 0.45 * unit.size;
  const bandLight = keyColour ? mix(keyColour, '#ffffff', 0.45) : '#ffffff';
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-face`} gradientUnits="userSpaceOnUse" x1={0} y1={base - CAP * s} x2={0} y2={base + 0.02 * s}>
          {stops.map(([at, c], i) => (
            <stop key={i} offset={at} stopColor={c} />
          ))}
        </linearGradient>
        {band !== null && (
          <>
            <linearGradient id={`${id}-band`} gradientUnits="userSpaceOnUse" x1={bandX - bandW} y1={0} x2={bandX + bandW} y2={0} gradientTransform={`rotate(-18 ${bandX} ${base - 0.4 * s})`}>
              <stop offset={0} stopColor={bandLight} stopOpacity={0} />
              <stop offset={0.42} stopColor={bandLight} stopOpacity={BAND_PEAK * 0.6} />
              <stop offset={0.5} stopColor="#ffffff" stopOpacity={BAND_PEAK} />
              <stop offset={0.58} stopColor={bandLight} stopOpacity={BAND_PEAK * 0.6} />
              <stop offset={1} stopColor={bandLight} stopOpacity={0} />
            </linearGradient>
            <clipPath id={`${id}-clip`}>{text(0, 0, {})}</clipPath>
          </>
        )}
      </defs>
      {/* the dark rim round the letters and their extrusion */}
      {[0, L / 2, L].map(k => text((d * k) / L, (d * k) / L, { fill: mat.rim, stroke: mat.rim, strokeWidth: 2 * BEVEL.rim * s, strokeLinejoin: 'round' }, `r${k}`))}
      {/* the extrusion, far to near */}
      {Array.from({ length: L }, (_, i) => L - i).map(k => text((d * k) / L, (d * k) / L, { fill: mix(mat.extrusion[0], mat.extrusion[1], k / L) }, `x${k}`))}
      {/* the bevel's dark and light edges, then the face */}
      {text(e, e, { fill: mat.dark })}
      {text(-e, -e, { fill: mat.light })}
      {text(0, 0, { fill: `url(#${id}-face)` })}
      {grainId && text(0, 0, { fill: `url(#${grainId})`, opacity: grainOpacity })}
      {shade < 1 && text(0, 0, { fill: '#000000', opacity: 1 - shade })}
      {band !== null && <rect x={pc.x - s} y={pc.y - s} width={pc.w + 2 * s} height={3 * s} fill={`url(#${id}-band)`} clipPath={`url(#${id}-clip)`} />}
    </g>
  );
};

/** A small four-pointed sparkle at the band's head, brightest halfway across. */
const Sparkle: React.FC<{ pose: UnitPose }> = ({ pose }) => {
  const u = pose.unit;
  if (pose.band === null) return null;
  const k = Math.sin(Math.PI * pose.band);
  const r = 0.26 * u.size * k;
  if (r < 0.5) return null;
  const x = u.block.x + pose.band * u.block.w;
  const y = u.block.y + 0.3 * u.size;
  const w = r * 0.16;
  const d = `M ${x} ${y - r} L ${x + w} ${y - w} L ${x + r} ${y} L ${x + w} ${y + w} L ${x} ${y + r} L ${x - w} ${y + w} L ${x - r} ${y} L ${x - w} ${y - w} Z`;
  return <path d={d} fill="#ffffff" opacity={0.9 * k} />;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const ff = FACE_FONTS[o.face];
  // the fonts load once per page; the render waits for them before anything is measured
  const font = loadGoogleFont(ff.family, { weight: String(ff.weight) });
  const script = loadGoogleFont(SCRIPT_FONT.family, { weight: String(SCRIPT_FONT.weight) });
  const both = useMemo(() => Promise.all([font.ready, o.script ? script.ready : Promise.resolve()]), [font.ready, script.ready, o.script]);
  const ready = useFontsReady(both);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan(
            { lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, ff.weight) },
            { script: (text, size) => measure(text, script.family, size, 0, false, SCRIPT_FONT.weight) },
          )
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, script.family, ff.weight],
  );
  if (!p) return null;
  const poses = posesAt(p, t);
  if (!poses.length) return null;
  const mat = materialOf(p);
  const key = keyOf(o, colours);
  const scriptColour = colours?.word ?? '#fbf6ff';
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {poses.map(pose => {
          const u = pose.unit;
          const cx = u.block.x + u.block.w / 2;
          const cy = u.block.y + u.block.h / 2;
          const grainId = u.grain && mat.grain ? `ct-${u.id.replace(/[^a-z0-9]/gi, '')}-grain` : null;
          return (
            <g
              key={u.id}
              opacity={pose.opacity}
              transform={`translate(${cx} ${cy}) scale(${pose.scale * pose.scaleX} ${pose.scale}) translate(${-cx} ${-cy})`}
              style={pose.blur > 0.3 ? { filter: `blur(${pose.blur.toFixed(2)}px)` } : undefined}
            >
              {grainId && u.grain && mat.grain && (
                <defs>
                  <pattern id={grainId} patternUnits="userSpaceOnUse" width={u.grain.tile} height={u.grain.tile}>
                    {u.grain.specks.map(([x, y, r, dark], i) => (
                      <circle key={i} cx={x} cy={y} r={r} fill={dark ? mat.grain!.dark : mat.grain!.light} />
                    ))}
                    {u.grain.cracks.map((c, i) => (
                      <polyline key={`c${i}`} points={c.map(pt => `${pt.x},${pt.y}`).join(' ')} fill="none" stroke={o.material === 'ice' ? mat.grain!.light : mat.grain!.dark} strokeWidth={Math.max(0.6, 0.012 * u.size)} />
                    ))}
                  </pattern>
                </defs>
              )}
              {u.words.map((w, k) =>
                w.pieces.map((pc, i) =>
                  pc.script ? (
                    <text
                      key={`${k}-${i}`}
                      x={pc.x}
                      y={pc.y + BASE * pc.size}
                      fontFamily={`"${SCRIPT_FONT.family}", cursive`}
                      fontWeight={SCRIPT_FONT.weight}
                      fontSize={pc.size}
                      fill={scriptColour}
                      stroke={mat.rim}
                      strokeWidth={0.12 * pc.size}
                      strokeLinejoin="round"
                      paintOrder="stroke"
                      style={{ whiteSpace: 'pre' }}
                    >
                      {pc.text}
                    </text>
                  ) : (
                    <ChromePiece
                      key={`${k}-${i}`}
                      id={`ct-${u.id.replace(/[^a-z0-9]/gi, '')}-${k}-${i}`}
                      pc={pc}
                      family={font.family}
                      weight={ff.weight}
                      mat={mat}
                      keyColour={w.key && u.keyColour ? key : null}
                      band={pose.band}
                      shade={pose.shade}
                      unit={u}
                      grainId={grainId}
                      grainOpacity={mat.grain?.opacity ?? 0}
                    />
                  ),
                ),
              )}
              {mat.sparkle && <Sparkle pose={pose} />}
            </g>
          );
        })}
      </svg>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
