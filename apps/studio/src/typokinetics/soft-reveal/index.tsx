// soft-reveal: a line at a time. A soft front moves along it: behind the front the letters are sharp, inside it they
// come up from blur (or from nothing, or from behind a feathered mask), ahead of it nothing shows. The line holds
// whole, then the same front takes it out as the next one comes in. Everything about what is where and when is in
// plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, maskEdges, PITCH, piecesAt, plan, trusted, type Screen, type StylePlan } from './plan';

/** A soft shadow of the style's own under the letters, so they read on a busy picture. */
const shadow = (size: number) => `0 ${size * 0.03}px ${size * 0.3}px rgba(0,0,0,0.55), 0 0 ${size * 0.08}px rgba(0,0,0,0.35)`;

/** A feathered edge as a gradient: `visibleBefore` shows what lies before the edge, else what lies after it. */
const edge = ([a, b]: [number, number], visibleBefore: boolean) =>
  visibleBefore ? `linear-gradient(to right, #000 ${a}px, transparent ${b}px)` : `linear-gradient(to right, transparent ${a}px, #000 ${b}px)`;

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(Math.round(o.weight / 100) * 100) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = piecesAt(p, t);
  if (!live.length) return null;
  const word = colours?.word ?? '#ffffff';
  const base: React.CSSProperties = {
    position: 'absolute',
    // a script the font lacks falls back to the system's font, never to boxes
    fontFamily: `"${font.family}", sans-serif`,
    fontWeight: o.weight,
    lineHeight: 1,
    whiteSpace: 'pre',
  };
  const screens = [...new Set(live.map(l => l.screen))];
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {p.front === 'mask'
        ? screens.map(screen => <MaskLine key={screen.id} p={p} screen={screen} t={t} base={base} word={word} hero={colours?.hero} />)
        : live.map(({ screen, piece, alpha, blur }, i) => (
            <div
              key={`${screen.id}-${i}-${piece.row}`}
              style={{
                ...base,
                left: piece.x,
                top: piece.y,
                fontSize: screen.size,
                color: piece.hero && colours?.hero ? colours.hero : word,
                opacity: alpha,
                textShadow: shadow(screen.size),
                // only letters inside the front carry a blur
                filter: blur > 0.02 && p.blur > 0 ? `blur(${(blur * p.blur * screen.size).toFixed(2)}px)` : undefined,
              }}
            >
              {piece.text}
            </div>
          ))}
    </RegionClip>
  );
};

/** One line drawn behind feathered masks: one row at a time, the entering edge and the leaving edge over it. */
const MaskLine: React.FC<{ p: StylePlan; screen: Screen; t: number; base: React.CSSProperties; word: string; hero?: string }> = ({ p, screen, t, base, word, hero }) => {
  const pad = screen.size * 0.5;
  const rows = screen.rows.map((row, r) => ({ row, r, pieces: screen.pieces.filter(x => x.row === r) }));
  return (
    <>
      {rows.map(({ row, r, pieces }) => {
        const e = maskEdges(p, screen, r, t);
        // the mask's px are from the row area's left edge, which is `pad` left of the box's
        const shift = (v: [number, number]): [number, number] => [v[0] + pad, v[1] + pad];
        const enter = edge(shift(e.enter), !p.rtl);
        const leave = edge(shift(e.exit), p.rtl);
        const mask = `${enter}, ${leave}`;
        return (
          <div
            key={`${screen.id}-${r}`}
            style={{
              position: 'absolute',
              left: p.boxX - pad,
              top: row.y - screen.size * 0.3,
              width: p.boxWidth + 2 * pad,
              height: screen.size * PITCH + screen.size * 0.6,
              WebkitMaskImage: mask,
              WebkitMaskComposite: 'source-in',
              maskImage: mask,
              maskComposite: 'intersect',
            }}
          >
            {pieces.map((piece, i) => (
              <div
                key={i}
                style={{
                  ...base,
                  left: piece.x - p.boxX + pad,
                  top: screen.size * 0.3,
                  fontSize: screen.size,
                  color: piece.hero && hero ? hero : word,
                  textShadow: shadow(screen.size),
                }}
              >
                {piece.text}
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
