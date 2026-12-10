// word-conveyor: the lyric as a vertical list that rolls one step per sung word. The sung word rests sharp and white in
// a focus line beside a small arrow; the rows before and after it are blurred, grey and fanned. Everything about what is
// where and when is in plan.ts; this file draws `rowsAt` for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, markerAt, plan, resolve, ROW, rowsAt, type Pose } from './plan';

/** A colour as red, green and blue, or null when it is not a #rgb or #rrggbb colour. */
const rgbOf = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};

/** Between the grey (k = 0) and the word colour (k = 1); a colour that cannot be mixed switches halfway. */
const mix = (grey: string, word: string, k: number): string => {
  const a = rgbOf(grey);
  const b = rgbOf(word);
  if (!a || !b) return k >= 0.5 ? word : grey;
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
};

const Row: React.FC<{ pose: Pose; family: string; weight: number; colour: string }> = ({ pose, family, weight, colour }) => {
  const { entry, x, y, rot, scale, alpha, blur } = pose;
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y - entry.h / 2,
        width: entry.w + 4,
        height: entry.h,
        transformOrigin: `0px ${entry.h / 2}px`,
        transform: rot || scale !== 1 ? `rotate(${rot.toFixed(3)}deg) scale(${scale.toFixed(4)})` : undefined,
        opacity: alpha,
        filter: blur > 0.2 ? `blur(${blur.toFixed(2)}px)` : undefined,
        color: colour,
      }}
    >
      {entry.rows.map((text, r) => (
        <div
          key={r}
          style={{
            position: 'absolute',
            left: 0,
            top: r * entry.size * ROW,
            // a script the font lacks falls back to the system's font, never to boxes
            fontFamily: `"${family}", sans-serif`,
            fontWeight: weight,
            fontSize: entry.size,
            lineHeight: 1,
            whiteSpace: 'pre',
          }}
        >
          {text}
        </div>
      ))}
    </div>
  );
};

/** The small arrow beside the focus line, drawn as a shape. */
const Arrow: React.FC<{ x: number; y: number; size: number; colour: string; alpha: number }> = ({ x, y, size, colour, alpha }) => {
  const s = size;
  const stroke = Math.max(1.5, s * 0.13);
  return (
    <svg style={{ position: 'absolute', left: x, top: y - s / 2, opacity: alpha, overflow: 'visible' }} width={s} height={s} viewBox={`0 0 ${s} ${s}`}>
      <path
        d={`M ${stroke / 2} ${s / 2} L ${s - stroke / 2} ${s / 2} M ${s * 0.55} ${s * 0.16} L ${s - stroke / 2} ${s / 2} L ${s * 0.55} ${s * 0.84}`}
        fill="none"
        stroke={colour}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const rows = rowsAt(p, t);
  const markerAlpha = markerAt(p, t);
  if (!rows.length && markerAlpha <= 0) return null;
  const word = colours?.word ?? '#ffffff';
  // the arrow takes the video's accent colour when it gives one, else the words' colour
  const marker = p.geo.marker;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {rows.map(pose => (
        <Row key={pose.entry.id + pose.entry.at} pose={pose} family={font.family} weight={o.weight} colour={mix(o.context.colour, word, pose.lit)} />
      ))}
      {marker && markerAlpha > 0 ? <Arrow x={marker.x} y={marker.y} size={marker.size} colour={colours?.accent ?? word} alpha={markerAlpha} /> : null}
    </RegionClip>
  );
};

// light words with a grey list around them need a dark picture under them
export default { Scene, defaults: DEFAULTS, picture: () => () => 'dark' } satisfies Typokinetic<Options>;
