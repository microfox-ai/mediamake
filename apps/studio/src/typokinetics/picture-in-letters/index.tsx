// picture-in-letters: huge stacked rows that are windows onto the picture. While rows are up the picture behind is
// dimmed (`picture`, from the same timing), and inside the letters the picture shows at full brightness, a little lifted,
// with a thin light outline; the hero row is solid. A circle opening from the set's middle takes a set off onto the full
// picture where the song leaves room. Everything about what is where and when is in timing.ts and plan.ts; this file
// draws it for the current frame, as one SVG: the window letters are a mask over a copy of the picture.
import React, { useEffect, useId, useMemo, useState } from 'react';
import { continueRender, delayRender, useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { copyAt, edgeOf, plan, radiusAt, REVEAL, rowsAt, STAND_IN_METRICS, type Metrics } from './plan';
import { pictureOf, trusted } from './timing';

/** The hero row's colour when neither the option nor the video gives one: a warm red. */
const RED = '#ff4a36';
/** The words' colour for solid rows when the video gives none. */
const PAPER = '#f6f1e7';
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

/** The light of each picture, once read: where its brightest stretch lies, as parts of the frame. */
const lights = new Map<string, { x: number; y: number } | null>();

/**
 * Where the picture's brightest stretch lies on the frame (the picture sized as the cover sizes it), read once from a
 * small copy of it; the render waits for it. Null when it cannot be read.
 */
const useLightOf = (src: string | undefined, width: number, height: number) => {
  const key = `${src}|${width}x${height}`;
  const [light, setLight] = useState(() => (src ? lights.get(key) : null));
  useEffect(() => {
    if (!src || light !== undefined) return;
    const handle = delayRender('picture-in-letters: reading the picture');
    const done = (l: { x: number; y: number } | null) => {
      lights.set(key, l);
      setLight(l);
      continueRender(handle);
    };
    const img = new Image();
    img.onload = () => {
      try {
        const cw = 48;
        const ch = Math.max(1, Math.round((cw * height) / width));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) return done(null);
        // as 'cover': the picture's middle part that has the frame's shape
        const k = Math.max(width / img.naturalWidth, height / img.naturalHeight);
        const sw = width / k;
        const sh = height / k;
        ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, cw, ch);
        const px = ctx.getImageData(0, 0, cw, ch).data;
        const lum = (x: number, y: number) => {
          const i = (y * cw + x) * 4;
          return 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        };
        // the brightest stretch about a fifth of the frame wide, kept off the very edges
        const rx = Math.round(cw / 10);
        const ry = Math.round(ch / 10);
        let best = { x: 0.5, y: 0.5, v: -1 };
        for (let y = ry; y < ch - ry; y++)
          for (let x = rx; x < cw - rx; x++) {
            let v = 0;
            for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) v += lum(x + i, y + j);
            if (v > best.v) best = { x: (x + 0.5) / cw, y: (y + 0.5) / ch, v };
          }
        done({ x: best.x, y: best.y });
      } catch {
        done(null);
      }
    };
    img.onerror = () => done(null);
    img.src = src;
  }, [src, key, light, width, height]);
  return light ?? null;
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
  const light = useLightOf(artwork?.src, width, height);
  const id = `pil${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const p = useMemo(() => {
    if (!ready) return null;
    const metrics = metricsOf(font.family, o.weight);
    return plan({ lines, region, options: o, manifest, fps, metrics, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) });
  }, [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family]);
  if (!p) return null;
  const live = rowsAt(p, t);
  if (!live || (!live.rows.length && !live.screen.circle)) return null;
  const s = live.screen;
  const radius = radiusAt(s, t);
  const accent = o.colour || colours?.accent || colours?.hero || RED;
  const paper = colours?.word || PAPER;
  const family = `"${font.family}", sans-serif`;
  const copy = copyAt(s, o, region, { width, height }, t, light);
  const move = `translate(${copy.tx} ${copy.ty}) scale(${copy.scale})`;
  const lift = `brightness(${o.lift}) contrast(1.06)${o.mono ? ' grayscale(1)' : ''}`;
  const text = (r: (typeof live.rows)[number]['row'], props: React.SVGProps<SVGTextElement>) => (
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
  // how much of a window row's picture shows (with reveal, it fades in once the row has landed)
  const shown = (r: (typeof live.rows)[number]['row']) => (o.reveal ? Math.min(1, Math.max(0, (t - r.appear - s.enter) / REVEAL)) : 1);
  const windows = live.rows.filter(({ row }) => !row.solid);
  const solids = live.rows.filter(({ row }) => row.solid);
  const circle = radius > 0 ? <circle cx={s.cx} cy={s.cy} r={radius} fill="#000" /> : null;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <defs>
          <mask id={`${id}-win`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            {windows.map(({ row, strength }, i) => text(row, { key: i, fill: '#fff', fillOpacity: strength * shown(row) }))}
            {circle}
          </mask>
          <mask id={`${id}-out`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            <rect x={0} y={0} width={width} height={height} fill="#fff" />
            {circle}
          </mask>
          <clipPath id={`${id}-circle`}>
            <circle cx={s.cx} cy={s.cy} r={radius} />
          </clipPath>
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
        <g mask={`url(#${id}-win)`}>
          {artwork ? (
            <image href={artwork.src} x={0} y={0} width={width} height={height} preserveAspectRatio="xMidYMid slice" transform={move} style={{ filter: lift }} />
          ) : (
            // no picture to show: a two-colour fill that travels with the same move
            <rect x={-width} y={-height} width={3 * width} height={3 * height} fill={`url(#${id}-fill)`} transform={move} />
          )}
        </g>
        <g mask={`url(#${id}-out)`}>
          {solids.map(({ row, strength }, i) => text(row, { key: `s${i}`, fill: row.accent ? accent : paper, opacity: strength }))}
        </g>
        {radius > 0 && (
          <>
            {/* the circle: the picture undimmed inside it, as it lies behind, with a thin rim */}
            {artwork && (
              <g clipPath={`url(#${id}-circle)`}>
                <image href={artwork.src} x={0} y={0} width={width} height={height} preserveAspectRatio="xMidYMid slice" />
              </g>
            )}
            <circle cx={s.cx} cy={s.cy} r={radius} fill="none" stroke={LIGHT} strokeWidth={Math.max(1.5, 0.004 * Math.min(region.width, region.height))} />
          </>
        )}
      </svg>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS, picture: pictureOf } satisfies Typokinetic<Options>;
