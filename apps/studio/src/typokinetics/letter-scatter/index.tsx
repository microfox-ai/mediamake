// letter-scatter: the line breaks into single letters that fly into tidy rows as it starts (on the beat when it is
// locked), hold still to be read, and loosen out to linger dim and scattered behind the next line. Everything about
// what is where and when is in plan.ts; this file draws `lettersAt` and the hairlines between them for the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, hitsOf, lettersAt, linksAt, plan, trusted } from './plan';

/** The hairlines' colour when the video gives no accent: a coral that shows on a dark or a blue picture, never the words' white. */
const HAIRLINE = '#ff6a3d';
/** The hero word's colour when the video gives none: a warm yellow, never the words' white. */
const HERO = '#ffc83d';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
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
  const letters = lettersAt(p, t);
  if (!letters.length) return null;
  const links = linksAt(p, letters);
  const word = colours?.word ?? '#ffffff';
  const hero = colours?.hero ?? HERO;
  const accent = colours?.accent ?? HAIRLINE;
  // at least 2 px, so the lines show on a full-size video
  const stroke = Math.max(2, letters[0].size * 0.014);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {links.length ? (
        <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
          {links.map((k, i) => (
            <path
              key={i}
              d={`M ${k.x1.toFixed(1)} ${k.y1.toFixed(1)} Q ${k.qx.toFixed(1)} ${k.qy.toFixed(1)} ${k.x2.toFixed(1)} ${k.y2.toFixed(1)}`}
              fill="none"
              stroke={accent}
              strokeWidth={stroke}
              strokeLinecap="round"
              opacity={0.85 * k.alpha}
            />
          ))}
        </svg>
      ) : null}
      {letters.map((l, i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: l.cx - l.w / 2,
            top: l.cy - l.size / 2,
            width: l.w,
            height: l.size,
            // a script the font lacks falls back to the system's font, never to boxes
            fontFamily: `"${font.family}", sans-serif`,
            fontWeight: o.weight,
            fontSize: l.size,
            lineHeight: 1,
            textAlign: 'center',
            whiteSpace: 'pre',
            color: l.hero ? hero : word,
            opacity: l.opacity,
            textShadow: `0 0 ${Math.round(l.size * 0.05)}px rgba(0,0,0,0.55)`,
            transform:
              l.turn || l.scale !== 1 || l.sx !== 1 ? `rotate(${l.turn.toFixed(2)}deg) scale(${(l.scale * l.sx).toFixed(4)}, ${l.scale.toFixed(4)})` : undefined,
            transformOrigin: '50% 50%',
          }}
        >
          {l.ch}
        </div>
      ))}
    </RegionClip>
  );
};

export default {
  Scene,
  defaults: DEFAULTS,
  hits: (lines, options, manifest) => hitsOf(lines, options, manifest),
} satisfies Typokinetic<Options>;
