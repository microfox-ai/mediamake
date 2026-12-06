// hero-lockup: each phrase as one centred lockup, its key word huge and its small words tiny round it; lockups replace
// each other in one quick pass (a sideways whip with a direction blur, a colour shape that covers and uncovers, or a
// cut). Everything about what is where and when is in plan.ts; this file draws that for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Region, Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, edgeX, heroColourOf, liveAt, placed, plan, resolve, shapeColourOf, shapesAt, type Keep, type Lockup, type Pose } from './plan';

/** Copies drawn behind a moving lockup, fading, along its last frame's move: the whip's direction blur. */
const GHOSTS = 4;

/** Points down an edge, top to bottom, a little past the region. */
const edgePoints = (region: Region, c: number, seed: number): [number, number][] =>
  Array.from({ length: 17 }, (_, i) => {
    const y = region.y - 8 + (i * (region.height + 16)) / 16;
    return [edgeX(region, c, y, seed), y];
  });

/** The clip that leaves what the wipe has not covered (the old lockup) or has uncovered (the new one). */
const keepClip = (region: Region, k: Keep, frameW: number): string => {
  const pts = edgePoints(region, k.c, k.seed);
  const right = (k.side === 'ahead') === (k.dir === 1);
  const far = right ? frameW + 4000 : -4000;
  const poly = [...pts, [far, region.y + region.height + 8] as [number, number], [far, region.y - 8] as [number, number]];
  return `polygon(${poly.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;
};

type Faces = { heroFamily: string; fillerFamily: string; heroColour: string; word: string };

const Pieces: React.FC<{ l: Lockup; pose: Pose; o: Options; f: Faces; shift: number; alpha: number }> = ({ l, pose, o, f, shift, alpha }) => (
  <>
    {l.pieces.map((piece, i) => {
      const b = placed(l, { ...pose, dx: pose.dx + shift }, piece);
      const face = piece.hero ? o.hero : o.filler;
      const colour = piece.hero ? f.heroColour : f.word;
      const size = piece.size * pose.scale;
      return (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: b.x,
            top: b.y,
            width: b.w + 2,
            height: b.h,
            // a script the font lacks falls back to the system's font, never to boxes
            fontFamily: `"${piece.hero ? f.heroFamily : f.fillerFamily}", sans-serif`,
            fontWeight: face.weight,
            fontStyle: face.italic ? 'italic' : 'normal',
            fontSize: size,
            lineHeight: 1,
            whiteSpace: 'pre',
            color: colour,
            opacity: alpha * (piece.hero ? 1 : o.filler.opacity),
            textShadow:
              piece.hero && o.hero.glow
                ? `0 0 ${(0.06 * size).toFixed(1)}px ${colour}, 0 0 ${(0.3 * size).toFixed(1)}px ${colour}`
                : '0 0.03em 0.14em rgba(0,0,0,0.45)',
          }}
        >
          {piece.text}
        </div>
      );
    })}
  </>
);

const LockupView: React.FC<{ l: Lockup; pose: Pose; o: Options; f: Faces; region: Region; frameW: number }> = ({ l, pose, o, f, region, frameW }) => {
  const smear = Math.abs(pose.smear) > 2 ? pose.smear : 0;
  const blur = Math.min(10, Math.abs(smear) * 0.04);
  return (
    <div style={{ position: 'absolute', inset: 0, clipPath: pose.keep ? keepClip(region, pose.keep, frameW) : undefined, opacity: pose.opacity }}>
      <div style={{ position: 'absolute', inset: 0, filter: blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : undefined }}>
        {smear !== 0 &&
          Array.from({ length: GHOSTS }, (_, k) => (
            <Pieces key={k} l={l} pose={pose} o={o} f={f} shift={(-smear * (k + 1)) / GHOSTS} alpha={0.4 * (1 - (k + 1) / (GHOSTS + 1))} />
          ))}
        <Pieces l={l} pose={pose} o={o} f={f} shift={0} alpha={1} />
      </div>
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // both fonts load once per page; the render waits for them before anything is measured
  const heroFont = loadGoogleFont(o.hero.font, { weight: String(o.hero.weight), style: o.hero.italic ? 'italic' : 'normal' });
  const fillerFont = loadGoogleFont(o.filler.font, { weight: String(o.filler.weight), style: o.filler.italic ? 'italic' : 'normal' });
  const both = useMemo(() => Promise.all([heroFont.ready, fillerFont.ready]), [heroFont.ready, fillerFont.ready]);
  const ready = useFontsReady(both);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            measure: (text, size) => measure(text, fillerFont.family, size, 0, o.filler.italic, o.filler.weight),
            measureHero: (text, size) => measure(text, heroFont.family, size, 0, o.hero.italic, o.hero.weight),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, heroFont.family, fillerFont.family],
  );
  if (!p) return null;
  const live = liveAt(p, t);
  const shapes = shapesAt(p, t);
  if (!live.length && !shapes.length) return null;
  const f: Faces = { heroFamily: heroFont.family, fillerFamily: fillerFont.family, heroColour: heroColourOf(o, colours), word: colours?.word ?? '#ffffff' };
  const shapeColour = shapeColourOf(o, colours);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {live.map(({ lockup, pose }) => (
        <LockupView key={lockup.id} l={lockup} pose={pose} o={o} f={f} region={region} frameW={width} />
      ))}
      {shapes.length > 0 && (
        <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          {shapes.map(s => {
            // the band between the trailing and the leading edge: decoration, gone once the pass is over
            const lead = edgePoints(region, s.lead, s.seed);
            const trail = edgePoints(region, s.trail, s.seed).reverse();
            return <polygon key={s.pass.from} points={[...lead, ...trail].map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} fill={shapeColour} />;
          })}
        </svg>
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
