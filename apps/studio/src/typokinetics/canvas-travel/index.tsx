// canvas-travel: every phrase of a stretch of singing set on one big canvas at its own angle and size; a camera rests on
// the phrase being sung, level, and travels (turning, gliding, zooming) to the next, the earlier phrases staying where
// they were, fainter. Everything about what is where and when is in plan.ts; this file draws that for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { drawnCopy, drawnPiece, edgeOf, framesAt, plan, resolve, type Drawn } from './plan';

/** How strongly the copies of the key word show round the line being read. */
const COPY_STRENGTH = 0.3;

const Word: React.FC<{ d: Drawn; text: string; family: string; weight: number; colour: string; mirror?: boolean; shadow: boolean }> = ({ d, text, family, weight, colour, mirror, shadow }) => (
  <div
    style={{
      position: 'absolute',
      left: d.x - d.w / 2,
      top: d.y - d.size / 2,
      width: d.w + 2,
      height: d.size,
      // a script the font lacks falls back to the system's font, never to boxes
      fontFamily: `"${family}", sans-serif`,
      fontWeight: weight,
      fontSize: d.size,
      lineHeight: 1,
      whiteSpace: 'pre',
      color: colour,
      opacity: d.alpha,
      transform: `rotate(${d.angle.toFixed(3)}deg)${d.flip < 1 ? ` scaleY(${d.flip.toFixed(3)})` : ''}${mirror ? ' scaleX(-1)' : ''}`,
      transformOrigin: `${d.w / 2}px ${d.size / 2}px`,
      textShadow: shadow ? '0 0.03em 0.14em rgba(0,0,0,0.45)' : undefined,
    }}
  >
    {text}
  </div>
);

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const frames = framesAt(p, t);
  if (!frames.length) return null;
  const word = colours?.word ?? '#ffffff';
  const hero = colours?.hero ?? word;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {frames.map(f => (
        <React.Fragment key={f.run.from}>
          {/* the copies of the key word lie under the lines */}
          {f.shown.flatMap(({ block, current }) =>
            current > 0.003
              ? block.copies.map((c, i) => (
                  <Word key={`${block.id}-c${i}`} d={drawnCopy(p, f.camera, c, COPY_STRENGTH * current)} text={c.text} family={font.family} weight={o.weight} colour={word} mirror={c.mirror} shadow={false} />
                ))
              : [],
          )}
          {f.shown.flatMap(({ block, strength }) =>
            block.pieces.map((piece, i) => {
              const d = drawnPiece(p, f.camera, block, piece, strength, t);
              return d ? <Word key={`${block.id}-${i}`} d={d} text={piece.text} family={font.family} weight={o.weight} colour={piece.hero ? hero : word} shadow /> : null;
            }),
          )}
        </React.Fragment>
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
