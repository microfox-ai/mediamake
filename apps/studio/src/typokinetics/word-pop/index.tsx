// word-pop: captions a word at a time, each popping in alone at the same spot and replaced by the next with a cut.
// Everything about what is where and when is in plan.ts; this file draws `poseAt` for the current frame, inside the
// region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, FONTS, optionsOf, type Options } from './options';
import { coloursOf, edgeOf, plan, poseAt, trusted } from './plan';

/** What keeps the words readable, as a text-shadow in em: a soft dark shadow, a thin dark outline, or a soft glow. */
const edgeShadow = (edge: Options['edge'], colour: string): string => {
  if (edge === 'outline') {
    const ring = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return `${(Math.cos(a) * 0.035).toFixed(3)}em ${(Math.sin(a) * 0.035).toFixed(3)}em 0 rgba(0,0,0,0.9)`;
    });
    return [...ring, '0 0.03em 0.1em rgba(0,0,0,0.45)'].join(', ');
  }
  if (edge === 'glow') return `0 0 0.06em ${colour}, 0 0 0.22em rgba(255,255,255,0.55), 0 0.02em 0.08em rgba(0,0,0,0.35)`;
  return '0 0.03em 0.05em rgba(0,0,0,0.55), 0 0.02em 0.22em rgba(0,0,0,0.45), 0 0 0.5em rgba(0,0,0,0.25)';
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const weight = FONTS[o.font];
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, weight],
  );
  if (!p) return null;
  const { pieces, pills } = poseAt(p, t);
  if (!pieces.length && !pills.length) return null;
  const c = coloursOf(o, colours);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {pills.map(b => (
        // an outline only: the words sit on the picture, never on a filled box
        <div
          key={`pill-${b.unit}`}
          style={{
            position: 'absolute',
            left: b.x,
            top: b.y,
            width: b.w,
            height: b.h,
            boxSizing: 'border-box',
            border: `${b.line.toFixed(2)}px solid ${c.pill}`,
            borderRadius: b.h / 2,
            opacity: b.opacity,
            boxShadow: '0 0 6px rgba(0,0,0,0.35)',
          }}
        />
      ))}
      {pieces.map((d, i) => {
        const colour = d.role === 'key' ? c.key : d.role === 'current' ? c.pill : c.word;
        const shadow = edgeShadow(o.edge, colour);
        return (
          <div
            key={`${d.unit}-${d.word}-${i}`}
            style={{
              position: 'absolute',
              left: d.x,
              top: d.y,
              width: d.w,
              height: d.size,
              // a script the font lacks falls back to the system's font, never to boxes
              fontFamily: `"${font.family}", sans-serif`,
              fontWeight: weight,
              fontSize: d.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              // centred on its measured box, so a face drawn a hair wider than measured spills evenly on both sides
              display: 'flex',
              justifyContent: 'center',
              color: colour,
              textShadow: d.glow ? `0 0 0.08em ${c.key}, 0 0 0.3em ${c.key}, ${shadow}` : shadow,
              opacity: d.opacity,
            }}
          >
            {d.text}
          </div>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
