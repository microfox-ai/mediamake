// offset-echo: a word pops in letter by letter and a stack of offset copies of its letters fans out behind it, each
// copy edged in a dark line; it holds, then the next word cuts it away, or its copies fold back and its letters scatter.
// Everything about what is where and when is in plan.ts; this file draws `poseAt` for the current frame, inside the
// region: every copy layer behind every letter (the farthest first), then the letters in front.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { paletteOf } from './colours';
import { DEFAULTS, FACES, optionsOf, type Options } from './options';
import { copyOffset, edgeOf, plan, poseAt, trusted, type Drawn } from './plan';

/** The keyline round every letter and copy, em: drawn twice as wide under the fill, so this much shows outside it. */
const KEYLINE = 0.022;

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const face = FACES[o.variant];
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(face.font, { weight: String(face.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, face.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, face.weight],
  );
  const pal = useMemo(() => paletteOf(o, colours), [o, colours?.word, colours?.hero, colours?.accent]);
  if (!p) return null;
  const drawn = poseAt(p, t);
  if (!drawn.length) return null;
  const units = new Map(p.units.map(u => [u.id, u]));
  const letter = (d: Drawn, key: string, dx: number, dy: number, fill: string, opacity: number, front: boolean) => (
    <div
      key={key}
      style={{
        position: 'absolute',
        left: d.x + dx,
        top: d.y + dy,
        width: d.w,
        height: d.size,
        // a script the font lacks falls back to the system's font, never to boxes
        fontFamily: `"${font.family}", sans-serif`,
        fontWeight: face.weight,
        fontSize: d.size,
        lineHeight: 1,
        whiteSpace: 'pre',
        // centred on its measured box, so a face drawn a hair wider than measured spills evenly on both sides
        display: 'flex',
        justifyContent: 'center',
        color: fill,
        WebkitTextStroke: `${(2 * KEYLINE).toFixed(3)}em ${pal.ink}`,
        paintOrder: 'stroke fill',
        textShadow: front ? '0 0.02em 0.07em rgba(0,0,0,0.35)' : undefined,
        opacity,
        transform: d.turn || d.scale !== 1 ? `rotate(${d.turn.toFixed(2)}deg) scale(${d.scale.toFixed(4)})` : undefined,
        transformOrigin: '50% 50%',
      }}
    >
      {d.text}
    </div>
  );
  const layers: React.ReactNode[] = [];
  // the copies, farthest first, every letter's copy at a depth before the next depth in; a copy of one letter never
  // lies over the word in front
  for (let k = o.copies; k >= 1; k--)
    for (const d of drawn) {
      if (d.spread <= 0) continue;
      const [ox, oy] = copyOffset(p, units.get(d.unit)!, k, d.spread);
      const near = Math.min(1, d.scale);
      layers.push(letter(d, `${d.unit}-${d.letter}-c${k}`, ox * near, oy * near, pal.copies[k - 1], d.opacity * pal.alphas[k - 1], false));
    }
  for (const d of drawn) layers.push(letter(d, `${d.unit}-${d.letter}`, 0, 0, d.role === 'key' ? pal.key : pal.word, d.opacity, true));
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {layers}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
