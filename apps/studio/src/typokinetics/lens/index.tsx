// lens: the line sits faint in rows over the region, a drawn lens glides from word to word as they are sung and the
// word under it glows, while the sung words collect in a small line at the top. Everything about what is where and
// when is in plan.ts; this file draws the plan at the frame: the lens (an SVG outline with a light tint, under the
// words, so it never hides a letter), the field's words, the built line.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, GLOW_REACH, plan, poseAt, settle, type LensPose } from './plan';

/** A colour as r, g, b when it is written #rgb or #rrggbb; null otherwise. */
const rgbOf = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
/** `a` mixed toward `b` by k (0 to 1); a colour that is not hex switches at the half. */
const mix = (a: string, b: string, k: number): string => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return k < 0.5 ? a : b;
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * k));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
};
const withAlpha = (c: string, alpha: number): string => {
  const x = rgbOf(c);
  return x ? `rgba(${x[0]}, ${x[1]}, ${x[2]}, ${alpha.toFixed(3)})` : c;
};

/** The lens: a tint inside, the outline, and for the magnifier its handle, an outlined capsule. */
const Lens: React.FC<{ lens: LensPose; colour: string }> = ({ lens, colour }) => {
  const { cx, cy, geom: g, kind } = lens;
  const stroke = withAlpha(colour, 0.9);
  const tint = withAlpha(colour, 0.06);
  const outline =
    kind === 'pill' ? (
      <rect x={cx - g.a} y={cy - g.b} width={2 * g.a} height={2 * g.b} rx={g.b} ry={g.b} fill={tint} stroke={stroke} strokeWidth={g.sw} />
    ) : (
      <ellipse cx={cx} cy={cy} rx={g.a} ry={g.b} fill={tint} stroke={stroke} strokeWidth={g.sw} />
    );
  let handle: React.ReactNode = null;
  if (g.handle) {
    const { x0, y0, x1, y1, hw } = g.handle;
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / len) * (hw / 2);
    const ny = ((x1 - x0) / len) * (hw / 2);
    const r = hw / 2;
    const P = (x: number, y: number) => `${(cx + x).toFixed(2)} ${(cy + y).toFixed(2)}`;
    const d = `M ${P(x0 + nx, y0 + ny)} L ${P(x1 + nx, y1 + ny)} A ${r} ${r} 0 0 0 ${P(x1 - nx, y1 - ny)} L ${P(x0 - nx, y0 - ny)} Z`;
    handle = <path d={d} fill={tint} stroke={stroke} strokeWidth={g.sw} strokeLinejoin="round" />;
  }
  return (
    <g opacity={lens.opacity}>
      {handle}
      {outline}
    </g>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => settle(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const pose = poseAt(p, t);
  if (!pose.field) return null;
  const word = colours?.word ?? '#ffffff';
  const glow = o.glow.trim() ? o.glow : word;
  const key = colours?.hero ?? o.key;
  // a script the font lacks falls back to the system's font, never to boxes
  const family = `"${font.family}", sans-serif`;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {pose.lens ? (
        <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          <Lens lens={pose.lens} colour={word} />
        </svg>
      ) : null}
      {pose.words.map(w => {
        const lit = w.keyed ? key : glow;
        const colour = w.glow > 0 ? mix(word, lit, w.glow) : word;
        const s = w.size;
        const halo =
          w.glow > 0.01
            ? [0.08, 0.18, GLOW_REACH].map((k, i) => `0 0 ${(k * s).toFixed(1)}px ${withAlpha(lit, w.glow * [0.9, 0.7, 0.5][i])}`).join(', ')
            : `0 0 ${(0.12 * s).toFixed(1)}px rgba(0, 0, 0, 0.55)`;
        return (
          <div
            key={w.key}
            style={{
              position: 'absolute',
              left: w.x,
              top: w.y,
              width: w.w,
              height: w.h,
              fontFamily: family,
              fontWeight: o.weight,
              fontSize: s,
              lineHeight: `${w.h}px`,
              whiteSpace: 'pre',
              color: colour,
              opacity: w.opacity,
              textShadow: halo,
            }}
          >
            {w.text}
          </div>
        );
      })}
      {pose.built.map(b => (
        <div
          key={b.key}
          style={{
            position: 'absolute',
            left: b.x,
            top: b.y,
            width: b.w,
            height: b.h,
            fontFamily: family,
            fontWeight: o.weight,
            fontSize: b.size,
            lineHeight: `${b.h}px`,
            whiteSpace: 'pre',
            color: word,
            opacity: b.opacity,
            textShadow: `0 0 ${(0.15 * b.size).toFixed(1)}px rgba(0, 0, 0, 0.6)`,
          }}
        >
          {b.text}
        </div>
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
