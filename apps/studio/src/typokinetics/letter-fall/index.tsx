// letter-fall: a line stands in the upper part of the region, word by word as it is sung; when it has been read its
// letters let go one after another, fall, tumble, bounce and come to rest in a heap along the region's floor, while the
// next line stands where it stood. Everything about what is where and when is in plan.ts; this file draws the plan at
// the frame: each letter as plain text turned and placed by its pose (no filter a letter).
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { coloursOf, drawnAt, edgeOf, plan, resolve } from './plan';

/** A heavy sans, so the letters look like objects. */
const FACE = 'Archivo Black';
const WEIGHT = 400;
/** The letters' edge: a dark stroke under the fill and a soft drop, as a share of the size. */
const STROKE = 0.07;

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind, an unknown choice or one out of range gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(FACE, { weight: String(WEIGHT) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, WEIGHT) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const drawn = drawnAt(p, t);
  if (!drawn.length) return null;
  const c = coloursOf(colours);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {drawn.map(({ l, pose }, i) => (
        <div
          key={`${l.unit}-${i}`}
          style={{
            position: 'absolute',
            left: pose.cx - l.w / 2,
            top: pose.cy - l.size / 2,
            width: l.w,
            height: l.size,
            transformOrigin: `${l.w / 2}px ${l.size / 2}px`,
            transform: `rotate(${pose.turn}deg) scale(${pose.scale})`,
            // a script the face lacks falls back to the system's font, never to boxes
            fontFamily: `"${font.family}", sans-serif`,
            fontWeight: WEIGHT,
            fontSize: l.size,
            lineHeight: 1,
            whiteSpace: 'pre',
            color: l.key ? c.hero : c.word,
            WebkitTextStroke: `${STROKE * l.size}px ${c.edge}`,
            paintOrder: 'stroke fill',
            textShadow: `0 ${0.03 * l.size}px ${0.08 * l.size}px rgba(0,0,0,0.55)`,
            opacity: pose.alpha,
          }}
        >
          {l.ch}
        </div>
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
