// shape-wipe: a line at a time, centred. A big flat shape (a blob that opens into a ring, discs, brush strokes, clouds,
// wedges, claw slashes) grows over the old line until it fills the region, the words swap under it, and it opens off
// the new line. With the wipe the picture eases to a new palette, and under the full cover it may turn light or dark
// (`picture`, from the same timing); a shape that would vanish on that picture gets a rim (colour.ts). Everything
// about what is where and when is in timing.ts, plan.ts and shapes.ts; this file draws it for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { TypeColours, Typokinetic, TypokineticProps } from '../types';
import { lightness, rimOf, shapeColourOf } from './colour';
import { DEFAULTS, type Options } from './options';
import { edgeOf, liveAt, plan, type Unit } from './plan';
import { pictureOf, resolve } from './timing';

export { shapeColourOf };

/**
 * The words' ink for a screen: on its resting disc, the one that reads on the disc; else the one that suits the
 * picture's tone (dark words on a light picture, light on a dark one); on the picture as it is, the video's own word
 * colour.
 */
const inkOf = (u: Unit, o: Options, colours: TypeColours | undefined, shape: string) => {
  if (u.rest) return (lightness(shape) ?? 0) > 0.55 ? o.ink.dark : o.ink.light;
  return u.tone === 'light' ? o.ink.dark : u.tone === 'dark' ? o.ink.light : (colours?.word ?? o.ink.light);
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as the plan takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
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
  const live = liveAt(p, t);
  const rests = live.units.flatMap(x => (x.rest ? [x.rest] : []));
  if (!live.now && !live.units.length) return null;
  const fill = shapeColourOf(o, colours);
  // a rim that keeps the shape seen on the tones it passes between (the rest discs: on the tone they sit on)
  const short = Math.min(region.width, region.height);
  const tones = live.pass ? [live.pass.before, live.pass.tone] : live.units.map(x => x.unit.tone);
  const { colour: rim, width: rimWidth } = rimOf(fill, o, tones, colours, short);
  const svg = (paths: string[], key: string) =>
    paths.length ? (
      <svg key={key} width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {paths.map((d, i) => (
          <path key={i} d={d} fill={fill} fillRule="evenodd" stroke={rim ?? 'none'} strokeWidth={rim ? rimWidth : 0} strokeLinejoin="round" />
        ))}
      </svg>
    ) : null;
  const restPaths = rests.map(r => `M${r.x - r.r} ${r.y}A${r.r} ${r.r} 0 1 0 ${r.x + r.r} ${r.y}A${r.r} ${r.r} 0 1 0 ${r.x - r.r} ${r.y}Z`);
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {svg([...restPaths, ...(live.now?.under ?? [])], 'under')}
      {live.units.map(({ unit, dy, rise }) => {
        const ink = inkOf(unit, o, colours, fill);
        const dark = (lightness(ink) ?? 1) < 0.5;
        return unit.words.map((w, i) => (
          <div
            key={`${unit.id}-${i}`}
            style={{
              position: 'absolute',
              left: w.x,
              top: w.y + dy,
              width: w.w + 2,
              // a script the font lacks falls back to the system's font, never to boxes
              fontFamily: `"${font.family}", sans-serif`,
              fontWeight: o.weight,
              fontSize: w.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: ink,
              opacity: rise,
              textShadow: dark ? '0 0.02em 0.1em rgba(255,255,255,0.22)' : '0 0.03em 0.14em rgba(0,0,0,0.4)',
            }}
          >
            {w.text}
          </div>
        ));
      })}
      {svg(live.now?.over ?? [], 'over')}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS, picture: pictureOf } satisfies Typokinetic<Options>;
