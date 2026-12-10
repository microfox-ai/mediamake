// tracking-squeeze: a word at a time in spaced capitals that arrive spread wide and close up tight as they are sung; a
// key word's giant gradient initial slides into place. Everything about what is where and when is in plan.ts; this file
// draws `poseAt` for the current frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, FONTS, optionsOf, type Options } from './options';
import { coloursOf, edgeOf, gradientOf, plan, poseAt, trailAt, trusted, type Drawn } from './plan';

/** A soft dark shadow under the letters, so they read on any picture. */
const SHADOW = '0 0.03em 0.06em rgba(0,0,0,0.55), 0 0.01em 0.25em rgba(0,0,0,0.35)';
/** The same as a filter, for letters whose fill is a gradient or empty (a text-shadow would show through them). */
const DROP = 'drop-shadow(0 0.03em 0.05em rgba(0,0,0,0.5))';
/** The echo look's trailing copies: how far back each looks (a share of the close-up left), and how strong it is drawn (the first is the letters' fill). */
const ECHO_LAGS = [0.35, 0.7, 1];
const ECHO_STRENGTH = [1, 0.5, 0.25];

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const { weight } = FONTS[o.font];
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
  const drawn = poseAt(p, t);
  if (!drawn.length) return null;
  const c = coloursOf(o, colours);
  // a script the font lacks falls back to the system's font, never to boxes
  const base: React.CSSProperties = { position: 'absolute', fontFamily: `"${font.family}", sans-serif`, fontWeight: weight, lineHeight: 1, whiteSpace: 'pre' };
  const at = (d: Drawn, x = d.x): React.CSSProperties => ({ ...base, left: x, top: d.y, fontSize: d.size });

  const echoes: React.ReactNode[] = [];
  if (o.look === 'echo')
    for (const u of p.units) {
      const trail = trailAt(p, u, t, ECHO_LAGS);
      if (!trail) continue;
      const mine = drawn.filter(d => d.unit === u.id && d.role === 'letter');
      // farthest copy first, so the nearest (the fill) lies on top
      for (let k = trail.length - 1; k >= 0; k--)
        for (const d of mine)
          echoes.push(
            <div key={`echo-${u.id}-${d.piece}-${k}`} style={{ ...at(d, trail[k][d.piece]), color: c.accent, opacity: d.opacity * ECHO_STRENGTH[k] }}>
              {d.text}
            </div>,
          );
    }

  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {/* the giant initial lies under the small letters it slides past */}
      {drawn
        .filter(d => d.role === 'initial')
        .map(d => {
          const [from, to] = gradientOf(p.units.find(u => u.id === d.unit)!, colours?.hero);
          return (
            <div
              key={`${d.unit}-${d.piece}`}
              style={{
                ...at(d),
                backgroundImage: `linear-gradient(180deg, ${from} 8%, ${to} 92%)`,
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                filter: DROP,
                opacity: d.opacity,
              }}
            >
              {d.text}
            </div>
          );
        })}
      {echoes}
      {drawn
        .filter(d => d.role !== 'initial')
        .map(d => {
          const outline = d.role === 'slider' || o.look === 'echo';
          // the outline letter takes the key colour only on a marked word (and within the 3-a-second cap)
          const stroke = d.role === 'slider' && d.keyColour ? c.accent : c.word;
          return (
            <div
              key={`${d.unit}-${d.piece}`}
              style={{
                ...at(d),
                color: outline ? 'transparent' : c.word,
                WebkitTextStroke: outline ? `${d.role === 'slider' ? 0.05 : 0.03}em ${stroke}` : undefined,
                textShadow: outline ? undefined : SHADOW,
                filter: outline ? DROP : undefined,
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
