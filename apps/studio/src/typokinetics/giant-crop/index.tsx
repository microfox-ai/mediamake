// giant-crop: a word of each unit far bigger than its band, cropped by the region's edges and pushed through like a
// ticker, with the unit's words small and whole beside it. Everything about what is where and when is in plan.ts;
// this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { copiesAt, echoesOf, giantAt, plan, resolve, sliceOf, type Card, type StylePlan } from './plan';

/** The style's own giant colour when neither the score nor the video gives one. */
const RED = '#ff3b2f';

/** One giant text at a position along the motion: upright, or turned to read upwards. */
const GiantText: React.FC<{ p: StylePlan; c: Card; pos: number; family: string; fill: string; opacity: number; clip?: string }> = ({ p, c, pos, family, fill, opacity, clip }) => {
  const style: React.CSSProperties = { fontFamily: family, fontSize: c.size, fill, opacity, whiteSpace: 'pre' };
  // the word starts at its low end upright; turned, it starts at the bottom of its span and reads up
  // the slice's clip sits on a group outside the turn, so it cuts the band as drawn, not the turned text's own frame
  return (
    <g clipPath={clip}>
      {p.turned ? (
        <text x={c.base} y={pos + c.len} transform={`rotate(-90 ${c.base.toFixed(2)} ${(pos + c.len).toFixed(2)})`} style={style}>
          {c.text}
        </text>
      ) : (
        <text x={pos} y={c.base} style={style}>
          {c.text}
        </text>
      )}
    </g>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
  // both fonts load once per page; the render waits for them before anything is measured
  const giantFont = loadGoogleFont(o.font, { weight: '400' });
  const copyFont = loadGoogleFont(o.copy.font, { weight: String(o.copy.weight) });
  const both = useMemo(() => Promise.all([giantFont.ready, copyFont.ready]), [giantFont.ready, copyFont.ready]);
  const ready = useFontsReady(both);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan(
            { lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, copyFont.family, size, 0, false, o.copy.weight) },
            // the giant words are measured in their own font
            (text, size) => measure(text, giantFont.family, size, 0, false, 400),
          )
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, giantFont.family, copyFont.family],
  );
  if (!p) return null;
  const giants = giantAt(p, t);
  const copies = copiesAt(p, t);
  if (!giants.length && !copies.length) return null;
  // a script the fonts lack falls back to the system's font, never to boxes
  const giantFamily = `"${giantFont.family}", "Arial Narrow", sans-serif`;
  const copyFamily = `"${copyFont.family}", sans-serif`;
  const fill = o.giant.colour || colours?.accent || RED;
  const word = o.copy.colour || colours?.word || '#ffffff';
  const { band } = p;
  const clipId = `giant-crop-band-${Math.round(region.x)}-${Math.round(region.y)}`;
  return (
    <RegionClip region={region} edge={p.edge}>
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'hidden' }}>
        <defs>
          <clipPath id={clipId}>
            <rect x={band.x} y={band.y} width={band.w} height={band.h} />
          </clipPath>
          {/* the echo slices: each a narrower strip across the band */}
          {[0.7, 0.4].map(keep => {
            const r = sliceOf(p, keep);
            return (
              <clipPath key={keep} id={`${clipId}-${keep}`}>
                <rect x={r.x} y={r.y} width={r.w} height={r.h} />
              </clipPath>
            );
          })}
        </defs>
        <g clipPath={`url(#${clipId})`}>
          {giants.flatMap(({ card, pos, speed }) =>
            echoesOf(p, card, pos, speed)
              .reverse()
              .map(e => (
                <GiantText
                  key={`${card.id}-echo-${e.keep}`}
                  p={p}
                  c={card}
                  pos={e.pos}
                  family={giantFamily}
                  fill={fill}
                  opacity={e.opacity * o.giant.opacity}
                  clip={e.keep < 1 ? `url(#${clipId}-${e.keep})` : undefined}
                />
              )),
          )}
          {giants.map(({ card, pos }) => (
            <GiantText key={card.id} p={p} c={card} pos={pos} family={giantFamily} fill={fill} opacity={o.giant.opacity} />
          ))}
        </g>
      </svg>
      {copies.map(({ copy, opacity }) =>
        copy.rows.map((row, i) => (
          <div
            key={`${copy.id}-${i}`}
            style={{
              position: 'absolute',
              left: row.x,
              top: row.y,
              fontFamily: copyFamily,
              fontWeight: o.copy.weight,
              fontSize: copy.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: word,
              opacity,
              // a soft shadow keeps the small words apart from a busy picture; it is not a box behind them
              textShadow: `0 0 ${(copy.size * 0.3).toFixed(1)}px rgba(0,0,0,0.55)`,
            }}
          >
            {row.text}
          </div>
        )),
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
