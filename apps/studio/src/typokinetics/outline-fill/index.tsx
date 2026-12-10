// outline-fill: a unit of one to three words at a time, centred. Its letters flick in as thin outlines that thicken just
// before it is sung, then fill to solid as each word is sung (or stay hollow, with only the marked word filling). The
// next unit cuts it off. Everything about what is where and when is in plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { coloursOf, drawAt, edgeOf, fontOf, plan, SHADOW, trusted, type Ink, type PiecePose } from './plan';

let inkCtx: CanvasRenderingContext2D | null = null;
const inkCache = new Map<string, { left: number; right: number }>();
/** How far a text's ink reaches past its advance on the left and the right, measured on the page once the font is in. */
const inkOn =
  (family: string, italic: boolean, weight: number): Ink =>
  (text, size) => {
    const key = `${family}|${italic}|${weight}|${size}|${text}`;
    const hit = inkCache.get(key);
    if (hit) return hit;
    if (!inkCtx) inkCtx = document.createElement('canvas').getContext('2d');
    if (!inkCtx) return { left: 0.06 * size, right: 0.16 * size };
    inkCtx.font = `${italic ? 'italic ' : ''}${weight} ${size}px "${family}"`;
    const m = inkCtx.measureText(text);
    const out = { left: Math.max(0, m.actualBoundingBoxLeft), right: Math.max(0, m.actualBoundingBoxRight - m.width) };
    inkCache.set(key, out);
    return out;
  };

/** A letter (or a whole word in another script): its outline when it is in, and its fill as a sweep from the left. */
const Piece: React.FC<{ pose: PiecePose; colour: string; stroke: number; size: number }> = ({ pose, colour, stroke, size }) => {
  const { piece, outline, fill } = pose;
  // the fill is painted through the letter's own shape; the box is widened so a leaning letter is filled to its tip
  const pad = 0.4 * size;
  const at = pad + fill * piece.w;
  const fillStyle: React.CSSProperties =
    fill > 0
      ? {
          backgroundImage: fill >= 1 ? `linear-gradient(${colour}, ${colour})` : `linear-gradient(90deg, ${colour} ${at.toFixed(1)}px, transparent ${at.toFixed(1)}px)`,
          WebkitBackgroundClip: 'text',
          backgroundClip: 'text',
          padding: `${(0.3 * size).toFixed(1)}px ${pad.toFixed(1)}px`,
          margin: `0 ${(-pad).toFixed(1)}px`,
        }
      : {};
  return (
    <span
      style={{
        color: 'transparent',
        WebkitTextStroke: outline ? `${stroke.toFixed(2)}px ${colour}` : '0px transparent',
        ...fillStyle,
      }}
    >
      {piece.text}
    </span>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const font = fontOf(o);
  // the font loads once per page; the render waits for it before anything is measured
  const loaded = loadGoogleFont(font.family, { weight: String(font.weight), style: font.italic ? 'italic' : 'normal' });
  const ready = useFontsReady(loaded.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            measure: (text, size) => measure(text, loaded.family, size, 0, font.italic, font.weight),
            ink: inkOn(loaded.family, font.italic, font.weight),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, loaded.family, font.italic, font.weight],
  );
  if (!p) return null;
  const poses = drawAt(p, t);
  if (!poses.length) return null;
  const c = coloursOf(o, colours);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {poses.map(pose =>
        pose.words.map(({ word, pieces }) => (
          <div
            key={`${pose.unit.id}-${word.row}-${word.x.toFixed(1)}`}
            style={{
              position: 'absolute',
              left: word.x,
              top: word.y,
              // a script the font lacks falls back to the system's font, never to boxes
              fontFamily: `"${loaded.family}", sans-serif`,
              fontWeight: font.weight,
              fontStyle: font.italic ? 'italic' : 'normal',
              fontSize: pose.unit.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              // a soft shadow under the outline keeps a hollow word legible over the picture (no box behind it)
              filter: `drop-shadow(0 0 ${(SHADOW * pose.unit.size * 0.5).toFixed(1)}px rgba(0,0,0,0.55))`,
            }}
          >
            {pieces.map((pp, i) => (
              <Piece key={i} pose={pp} colour={word.key ? c.key : c.word} stroke={pose.stroke} size={pose.unit.size} />
            ))}
          </div>
        )),
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
