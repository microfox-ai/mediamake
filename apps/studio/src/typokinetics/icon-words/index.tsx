// icon-words: a line builds word by word in one fixed layout, and some words are drawn as icons: a line doodle draws
// on in the word's own slot just before the word is sung, moves a little in place, and gives way to the word (or sits
// beside it when the song leaves no room). Everything about what is where and when is in plan.ts; this file draws the
// plan at the frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { ICONS, lengthOf, pathOf } from './icons';
import { DEFAULTS, optionsOf, type Options } from './options';
import { checked, drawAt, edgeOf, plan, type IconPose, type PiecePose, type ShapePose, type WordPose } from './plan';

const FALLBACK_WORD = '#ffffff';
/** The style's own key colour, for the icons and marked words when the video gives no hero colour. */
const KEY = '#ffb52e';
const sameColour = (a: string, b: string) => a.replace(/\s+/g, '').toLowerCase() === b.replace(/\s+/g, '').toLowerCase();
/** The soft dark shadow that keeps the words readable on a light picture, in em so it scales with the word. */
const SHADE = '0 0.04em 0.14em rgba(0,0,0,0.38), 0 0 0.4em rgba(0,0,0,0.25)';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

const Word: React.FC<{ pose: WordPose; family: string; weight: number; colour: string }> = ({ pose, family, weight, colour }) => {
  const { word: w, opacity, scale } = pose;
  return (
    <div
      style={{
        position: 'absolute',
        left: w.x,
        top: w.y,
        width: w.w,
        height: w.size,
        opacity,
        transform: `scale(${scale.toFixed(4)})`,
        transformOrigin: '50% 50%',
        // a script the font lacks falls back to the system's font, never to boxes
        fontFamily: `"${family}", sans-serif`,
        fontWeight: weight,
        fontSize: w.size,
        lineHeight: 1,
        whiteSpace: 'pre',
        color: colour,
        textShadow: SHADE,
      }}
    >
      {w.text}
    </div>
  );
};

/** An icon: its strokes drawn on in order along the pen's way, a soft dark line under each so it reads on any picture. */
const IconMark: React.FC<{ pose: IconPose; colour: string }> = ({ pose, colour }) => {
  const { icon, box: c, drawn, opacity, scale, rotate, sx, sy, skew, dy } = pose;
  const shape = ICONS[icon.name];
  const unitW = 100 * shape.aspect;
  const k = c.h / 100;
  const cx = c.x + c.w / 2;
  const cy = c.y + c.h / 2;
  const lens = shape.strokes.map(lengthOf);
  const total = lens.reduce((s, x) => s + x, 0) || 1;
  const hi = drawn * total;
  let at = 0;
  const width = 9;
  const transform =
    `translate(${cx.toFixed(1)} ${(cy + dy).toFixed(1)}) rotate(${rotate.toFixed(2)}) skewX(${skew.toFixed(2)}) ` +
    `scale(${(scale * sx * k).toFixed(4)} ${(scale * sy * k).toFixed(4)}) translate(${(-unitW / 2).toFixed(1)} -50)`;
  return (
    <g transform={transform} opacity={opacity}>
      {shape.strokes.map((st, i) => {
        const part = clamp((hi - at) / (lens[i] || 1));
        at += lens[i];
        if (part <= 0.001) return null;
        const d = pathOf(st);
        const dash = { pathLength: 1, strokeDasharray: `${part.toFixed(4)} 2` };
        return (
          <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={d} {...dash} stroke="rgba(0,0,0,0.36)" strokeWidth={width + 5} />
            <path d={d} {...dash} stroke={colour} strokeWidth={width} />
          </g>
        );
      })}
    </g>
  );
};

/** A piece of a word, dimmed, at its place while its letter shapes stand in the word's slot. */
const Piece: React.FC<{ pose: PiecePose; family: string; weight: number; colour: string }> = ({ pose, family, weight, colour }) => (
  <div
    style={{
      position: 'absolute',
      left: pose.piece.x,
      top: pose.word.y,
      height: pose.word.size,
      opacity: pose.opacity,
      fontFamily: `"${family}", sans-serif`,
      fontWeight: weight,
      fontSize: pose.word.size,
      lineHeight: 1,
      whiteSpace: 'pre',
      color: colour,
      textShadow: SHADE,
    }}
  >
    {pose.piece.text}
  </div>
);

const Shape: React.FC<{ pose: ShapePose; colour: string }> = ({ pose, colour }) => {
  const { shape: q, opacity, scale } = pose;
  const r = (q.s / 2) * scale;
  const common = { fill: colour, stroke: 'rgba(0,0,0,0.35)', strokeWidth: Math.max(1, q.s * 0.06), opacity };
  if (q.kind === 'circle') return <circle cx={q.x} cy={q.y} r={r} {...common} />;
  if (q.kind === 'square') return <rect x={q.x - r * 0.9} y={q.y - r * 0.9} width={r * 1.8} height={r * 1.8} {...common} />;
  return <polygon points={`${q.x},${q.y - r} ${q.x + r * 1.05},${q.y + r * 0.8} ${q.x - r * 1.05},${q.y + r * 0.8}`} {...common} />;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const merged = useMemo(() => optionsOf(options), [optionsKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => checked(merged), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: merged, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, merged, o.weight, manifest, fps, font.family],
  );
  if (!p) return null;
  const now = drawAt(p, t);
  if (!now.words.length && !now.icons.length && !now.shapes.length && !now.pieces.length) return null;
  const word = colours?.word ?? FALLBACK_WORD;
  // the key colour is the video's hero colour, or the style's own; never the same colour as the words
  const key = colours?.hero && !sameColour(colours.hero, word) ? colours.hero : KEY;
  const iconColour = o.colour || key;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {now.words.map(pose => (
        <Word key={`${pose.screen.id}-${pose.word.row}-${pose.word.x.toFixed(1)}`} pose={pose} family={font.family} weight={o.weight} colour={pose.word.key ? key : word} />
      ))}
      {now.pieces.map((pose, i) => (
        <Piece key={`${pose.screen.id}-p${i}`} pose={pose} family={font.family} weight={o.weight} colour={word} />
      ))}
      {(now.icons.length > 0 || now.shapes.length > 0) && (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          {now.icons.map(pose => (
            <IconMark key={pose.icon.key} pose={pose} colour={iconColour} />
          ))}
          {now.shapes.map((pose, i) => (
            <Shape key={`${pose.screen.id}-s${i}`} pose={pose} colour={key} />
          ))}
        </svg>
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
