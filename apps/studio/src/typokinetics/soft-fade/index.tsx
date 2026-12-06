// soft-fade: quiet phrases fade up as they are sung, letter-spaced and small, each line in its own colour; the line's
// end words (its marked words, when it has marks) turn a second colour as they are sung; the phrase fades away with its
// letters dropping unevenly, and the next one comes up out of the dark. Everything about what is where and when is in
// plan.ts; this file draws each letter's pose at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { brightnessAt, coloursOf, edgeOf, mix, piecesAt, plan, resolve, rgbaOf } from './plan';

/** The glow breathes this slowly (seconds a breath), only on the soft light round the letters, never the letters. */
const BREATH = 3.2;

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or out of range gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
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
  const live = piecesAt(p, t);
  if (!live.length) return null;
  const tones = new Map(p.units.map(u => [u.id, coloursOf(p, u, colours)]));
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ unit, piece, pose }, i) => {
        const tone = tones.get(unit.id)!;
        const colour = mix(mix(tone.base, tone.turn, pose.turn), '#000000', 1 - brightnessAt(unit, t));
        const breath = o.sustain === 'glow' ? 0.5 + 0.5 * Math.sin((2 * Math.PI * (t - unit.from)) / BREATH) : 0.4;
        const glow = o.sustain === 'glow' ? 0.28 + 0.27 * breath : 0.18;
        return (
          <div
            key={`${unit.id}-${i}`}
            style={{
              position: 'absolute',
              left: piece.x + pose.dx,
              top: piece.y + pose.drop,
              // a script the font lacks falls back to the system's font, never to boxes
              fontFamily: `"${font.family}", sans-serif`,
              fontWeight: o.weight,
              fontSize: piece.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: colour,
              opacity: pose.alpha,
              // a soft dark halo keeps small type readable on a busy picture; the coloured glow is the quiet light round it
              textShadow: `0 0 ${(piece.size * 0.09).toFixed(1)}px rgba(0,0,0,0.6), 0 0 ${(piece.size * 0.45).toFixed(1)}px ${rgbaOf(colour, glow)}`,
            }}
          >
            {piece.text}
          </div>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
