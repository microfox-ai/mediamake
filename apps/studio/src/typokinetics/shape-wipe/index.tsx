// shape-wipe: a line at a time, centred. A big flat shape (a blob that opens into a ring, discs, brush strokes, clouds,
// wedges, claw slashes) grows over the old line until it fills the region, the words swap under it, and it opens off
// the new line. Under the full cover the picture can swap its palette (`picture`, from the same timing). Everything
// about what is where and when is in timing.ts, plan.ts and shapes.ts; this file draws it for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { TypeColours, Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, liveAt, plan, type Unit } from './plan';
import { palettesOf, pictureOf, resolve } from './timing';

/** The look's own shape colour and rim, when the video gives no accent and the score names none. */
const CORAL = '#ff5a3c';
const RIM = '#ffd23f';

const lightness = (c: string): number | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The shape's colour: the score's, else the video's accent (from the artwork), else coral. */
export const shapeColourOf = (o: Pick<Options, 'colour'>, colours?: TypeColours) => o.colour || colours?.accent || CORAL;

/**
 * The words' ink for a screen: on its resting disc, the one that reads on the disc; else the one that suits the
 * palette's tone (dark words on a light picture, light on a dark one); on the picture as it is, the video's own word
 * colour.
 */
const inkOf = (u: Unit, o: Options, colours: TypeColours | undefined, shape: string) => {
  if (u.rest) return (lightness(shape) ?? 0) > 0.55 ? o.ink.dark : o.ink.light;
  const tone = palettesOf(o)[u.palette]?.tone;
  return tone === 'light' ? o.ink.dark : tone === 'dark' ? o.ink.light : (colours?.word ?? o.ink.light);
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
  const rim = o.rim === 'none' ? null : o.rim || RIM;
  const rimWidth = Math.max(2, 0.006 * Math.min(region.width, region.height));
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
