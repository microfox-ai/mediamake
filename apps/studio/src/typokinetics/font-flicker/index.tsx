// font-flicker: one word at a time, centred, its letters flicking between typefaces (thin, black, serif, condensed,
// display), each letter on its own, on the beat. Everything about what is where and when is in plan.ts; this file draws
// `poseAt` for the current frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, FACES, optionsOf, type Face, type Options } from './options';
import { coloursOf, edgeOf, facesOf, plan, poseAt, trusted, type Drawn } from './plan';

/** A soft dark shadow under the letters and a faint glow of their own colour, so every face reads on the picture. */
const shadowOf = (colour: string) => `0 0.03em 0.06em rgba(0,0,0,0.6), 0 0 0.25em rgba(0,0,0,0.35), 0 0 0.12em ${colour}66, 0 0 0.45em ${colour}33`;

/**
 * The drawn symbol that stands in for a letter for a moment: a ring with a spark in it where the letter is round
 * (O, 0), a four-pointed spark otherwise. Plain shapes drawn here, in the letter's colour.
 */
const Symbol: React.FC<{ d: Drawn; colour: string }> = ({ d, colour }) => {
  const s = d.h * 0.78;
  const round = /^[oO0]$/.test(d.text);
  const spark = (r: number, c: number) =>
    `M ${c} ${c - r} Q ${c + r * 0.18} ${c - r * 0.18} ${c + r} ${c} Q ${c + r * 0.18} ${c + r * 0.18} ${c} ${c + r} Q ${c - r * 0.18} ${c + r * 0.18} ${c - r} ${c} Q ${c - r * 0.18} ${c - r * 0.18} ${c} ${c - r} Z`;
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 100 100"
      style={{ position: 'absolute', left: d.cx - s / 2, top: d.y + d.h - s - d.h * 0.06, overflow: 'visible', filter: 'drop-shadow(0 0 4px rgba(0,0,0,0.6))' }}
    >
      {round ? (
        <>
          <circle cx={50} cy={50} r={42} fill="none" stroke={colour} strokeWidth={13} />
          <path d={spark(22, 50)} fill={colour} />
        </>
      ) : (
        <path d={spark(50, 50)} fill={colour} />
      )}
    </svg>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const faces = useMemo(() => facesOf(o), [o]);
  // every face of the set loads once per page; the render waits for all of them before anything is measured
  const loaded = useMemo(() => Object.fromEntries(faces.map(f => [f, loadGoogleFont(FACES[f].family, { weight: String(FACES[f].weight) })])) as Partial<Record<Face, ReturnType<typeof loadGoogleFont>>>, [faces]);
  const allReady = useMemo(() => Promise.all(Object.values(loaded).map(f => f!.ready)), [loaded]);
  const ready = useFontsReady(allReady);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const familyOf = (face: Face | null) => (face && loaded[face] ? loaded[face]!.family : 'sans-serif');
  const p = useMemo(
    () =>
      ready
        ? plan(
            { lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, 'sans-serif', size) },
            (face, text, size) => measure(text, familyOf(face), size, 0, false, FACES[face].weight),
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, loaded],
  );
  if (!p) return null;
  const drawn = poseAt(p, t);
  if (!drawn.length) return null;
  const c = coloursOf(o, colours);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {drawn.map(d => {
        const colour = d.tile ? d.tile.ink : d.key ? c.key : c.word;
        const glyph = d.w - d.h * Math.abs(Math.tan((d.skew * Math.PI) / 180));
        return (
          <React.Fragment key={`${d.unit}-${d.letter}`}>
            {d.tile && (
              // the letter's own paper scrap, behind it alone
              <div
                style={{
                  position: 'absolute',
                  left: d.tile.x,
                  top: d.tile.y,
                  width: d.tile.w,
                  height: d.tile.h,
                  background: d.tile.paper,
                  transform: `rotate(${d.tile.turn.toFixed(2)}deg)`,
                  boxShadow: '0 2px 6px rgba(0,0,0,0.45)',
                }}
              />
            )}
            {d.symbol ? (
              <Symbol d={d} colour={colour} />
            ) : (
              <div
                style={{
                  position: 'absolute',
                  left: d.cx - glyph / 2,
                  top: d.y,
                  width: glyph,
                  height: d.h,
                  // a script the faces lack falls back to the system's font, never to boxes
                  fontFamily: `"${familyOf(d.face)}", sans-serif`,
                  fontWeight: d.face ? FACES[d.face].weight : 400,
                  fontSize: d.size,
                  lineHeight: 1,
                  whiteSpace: 'pre',
                  display: 'flex',
                  justifyContent: 'center',
                  color: colour,
                  textShadow: d.tile ? 'none' : shadowOf(colour),
                  transform: d.skew ? `skewX(${(-d.skew).toFixed(2)}deg)` : undefined,
                }}
              >
                {d.text}
              </div>
            )}
          </React.Fragment>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
