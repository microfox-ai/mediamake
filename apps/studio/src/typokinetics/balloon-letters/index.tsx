// balloon-letters: a word or two at a time, centred, in puffy glossy letters that bounce in one after another, wobble
// and squash while they hold, change surface now and then, and squash flat or fall apart. Everything about what is
// where and when is in plan.ts; this file draws `poseAt` for the current frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, FACES, optionsOf, type Options } from './options';
import { paintOf } from './paint';
import { coloursOf, edgeOf, plan, poseAt, trusted } from './plan';

/** Room round each letter's box for the parts of a glyph that reach past its advance, in sizes. */
const PAD = { x: 0.3, y: 0.2 };

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const weight = FACES[o.face];
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.face, { weight: String(weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, weight],
  );
  const c = useMemo(() => coloursOf(o, colours), [o, colours?.hero, colours?.accent]);
  if (!p) return null;
  const drawn = poseAt(p, t);
  if (!drawn.length) return null;
  // a script the face lacks falls back to the system's font (with the same fill, rim and gloss), never to boxes
  const family = `"${font.family}", "Arial Rounded MT Bold", sans-serif`;
  const layers = drawn.map(d => {
    const colour = d.key ? c.key : c.palette[d.slot % c.palette.length];
    const px = PAD.x * d.size;
    const py = PAD.y * d.size;
    const style: React.CSSProperties = {
      position: 'absolute',
      left: 0,
      top: 0,
      width: d.w + 2 * px,
      height: d.size + 2 * py,
      paddingLeft: px,
      paddingTop: py,
      boxSizing: 'border-box',
      transformOrigin: '0 0',
      transform: `matrix(${d.m.map(v => v.toFixed(4)).join(',')}) translate(${(-px).toFixed(2)}px, ${(-py).toFixed(2)}px)`,
      opacity: d.opacity,
      fontFamily: family,
      fontWeight: weight,
      fontSize: d.size,
      lineHeight: 1,
      whiteSpace: 'pre',
    };
    return { d, style, paint: paintOf(d.material, colour, d.key) };
  });
  const clip: React.CSSProperties = { WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent', color: 'transparent' };
  // three passes, every letter in each: the rims and their soft shadow first (so a rim never covers a neighbour's
  // body), then the bodies, then the gloss
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {layers.map(({ d, style, paint }) => (
        <div key={`r-${d.unit}-${d.letter}`} style={{ ...style, color: paint.rim, WebkitTextStroke: `${(0.13 * d.size).toFixed(2)}px ${paint.rim}`, textShadow: '0 0.07em 0.09em rgba(0,0,0,0.42)' }}>
          {d.text}
        </div>
      ))}
      {layers.map(({ d, style, paint }) => (
        <div key={`b-${d.unit}-${d.letter}`} style={{ ...style, ...clip, backgroundImage: paint.body }}>
          {d.text}
        </div>
      ))}
      {layers.map(({ d, style, paint }) => (
        <div key={`g-${d.unit}-${d.letter}`} style={{ ...style, ...clip, backgroundImage: paint.gloss }}>
          {d.text}
        </div>
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
