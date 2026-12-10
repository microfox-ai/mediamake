// text-storm: the line being sung, a phrase at a time, in heavy capitals in one steady band across the middle of the
// region, and round it a storm of what has already been sung: fragments at many sizes blinking on in bursts, swapping
// tones, building over the section, thinning out at its end. Everything about what is where and when is in plan.ts;
// this file draws the plan at the frame. No filter: the reading copy's dark edge is a few text shadows.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { FACE, optionsOf, DEFAULTS, type Options } from './options';
import { drawnAt, edgeOf, KEY_DEFAULT, KEY_TONE, plan, TONES, trusted } from './plan';

/** The reading copy's dark edge: eight thin shadows round the letters and a soft one under them. */
const edgeShadow = (size: number) => {
  const e = Math.max(1, 0.045 * size);
  const ring = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.7, 0.7],
    [-0.7, 0.7],
    [0.7, -0.7],
    [-0.7, -0.7],
  ]
    .map(([x, y]) => `${(x * e).toFixed(1)}px ${(y * e).toFixed(1)}px 0 rgba(0,0,0,0.9)`)
    .join(', ');
  return `${ring}, 0 ${(0.06 * size).toFixed(1)}px ${(0.18 * size).toFixed(1)}px rgba(0,0,0,0.55)`;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the faces load once per page; the render waits for both before anything is measured
  const heavy = loadGoogleFont(FACE.family, { weight: String(FACE.read) });
  const lightFont = loadGoogleFont(FACE.family, { weight: String(FACE.storm) });
  const ready = useFontsReady(useMemo(() => Promise.all([heavy.ready, lightFont.ready]), [heavy.ready, lightFont.ready]));
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan(
            { lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, heavy.family, size, 0, false, FACE.read) },
            { light: (text, size) => measure(text, lightFont.family, size, 0, false, FACE.storm) },
          )
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, heavy.family, lightFont.family],
  );
  if (!p) return null;
  const drawn = drawnAt(p, t);
  if (!drawn.length) return null;
  const word = colours?.word ?? '#ffffff';
  const key = colours?.hero && colours.hero.toLowerCase() !== word.toLowerCase() ? colours.hero : KEY_DEFAULT;
  const colourOf = (tone: number) => {
    const c = TONES[tone]?.colour ?? 'word';
    return c === 'word' ? word : c === 'key' ? key : c;
  };
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {drawn.map(d =>
        d.kind === 'storm' ? (
          <div
            key={d.id}
            style={{
              position: 'absolute',
              left: d.x,
              top: d.y,
              // a script the face lacks falls back to the system's font, never to boxes
              fontFamily: `"${lightFont.family}", sans-serif`,
              fontWeight: FACE.storm,
              fontSize: d.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: colourOf(d.tone),
              opacity: TONES[d.tone]?.alpha ?? 1,
            }}
          >
            {d.text}
          </div>
        ) : (
          <div
            key={`${d.id}-${d.word}-${d.x.toFixed(1)}`}
            style={{
              position: 'absolute',
              left: d.x,
              top: d.y,
              fontFamily: `"${heavy.family}", sans-serif`,
              fontWeight: FACE.read,
              fontSize: d.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: d.tone === KEY_TONE ? key : word,
              textShadow: edgeShadow(d.size),
            }}
          >
            {d.text}
          </div>
        ),
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
