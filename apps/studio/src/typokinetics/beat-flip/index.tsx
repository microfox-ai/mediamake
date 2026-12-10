// beat-flip: one heavy word at a time stomps in and is cut by the next; on the beat the picture turns between dark
// and light and the words' ink turns with it (the video inverts its picture from `picture`). A held word gets a stack
// of repeats. Everything about what is where and when is in plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, hitsOf, inkFor, pictureOf, plan, poseAt, screenAt, trusted } from './plan';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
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
  const s = screenAt(p, t);
  if (!s) return null;
  const pose = poseAt(s, o, t);
  // the ink follows the picture the plan asked for at this screen: dark on a light picture, light on a dark one
  const ink = inkFor(s.tone, o, colours?.word);
  const accent = colours?.accent ?? o.accent;
  // a script the font lacks falls back to the system's font, never to boxes
  const family = `"${font.family}", "Arial Narrow", sans-serif`;
  const face = (r: (typeof s.rows)[number], key: string, extra: React.CSSProperties = {}) => (
    <div
      key={key}
      style={{
        position: 'absolute',
        left: r.x,
        top: r.y,
        width: r.w,
        height: r.h,
        fontFamily: family,
        fontWeight: o.weight,
        fontSize: r.size,
        lineHeight: `${r.h}px`,
        whiteSpace: 'pre',
        textAlign: 'center',
        color: r.hero && s.accent ? accent : ink,
        ...extra,
      }}
    >
      {r.text}
    </div>
  );
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {s.repeats
        .filter(r => t >= r.at)
        .map((r, i) =>
          face(r, `${s.id}-r${i}`, {
            opacity: r.alpha,
            // the lower repeats fade away downwards, like a reflection
            ...(r.y > s.rows[0].y && {
              WebkitMaskImage: 'linear-gradient(to bottom, #000 20%, transparent 100%)',
              maskImage: 'linear-gradient(to bottom, #000 20%, transparent 100%)',
            }),
          }),
        )}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width,
          height,
          transformOrigin: `${s.cx}px ${s.cy}px`,
          transform: `translate(${pose.dx.toFixed(2)}px, ${pose.dy.toFixed(2)}px) scale(${pose.scale.toFixed(4)})`,
          filter: pose.blur > 0.3 ? `blur(${pose.blur.toFixed(1)}px)` : undefined,
          opacity: pose.alpha,
        }}
      >
        {s.rows.map((r, i) => face(r, `${s.id}-${i}`))}
      </div>
    </RegionClip>
  );
};

export default {
  Scene,
  defaults: DEFAULTS,
  hits: (lines, options, manifest) => hitsOf(lines, options, manifest),
  picture: (lines, options, manifest) => pictureOf(lines, options, manifest),
} satisfies Typokinetic<Options>;
