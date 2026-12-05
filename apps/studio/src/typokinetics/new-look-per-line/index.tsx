// new-look-per-line: every line its own composition (a wave, a tiled wall, turning rings, a scatter, a giant word, a
// framed stack, spaced dropping letters, or plain in the middle), cutting hard to the next. Everything about what is
// where and when is in plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import type { Deco, Piece } from './pieces';
import { edgeOf, pictureOf, plan, poseAt, screensAt, trusted, type Screen } from './plan';

const ROUND_WEIGHT = 600;
const BOLD_WEIGHT = 400;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** A stroke drawn on from its start over `dur` seconds. */
const drawn = (at: number, dur: number, t: number) => clamp((t - at) / Math.max(0.01, dur));

const DecoLine: React.FC<{ deco: Deco; screen: Screen; t: number; colour: string }> = ({ deco, screen, t, colour }) => {
  if (deco.kind === 'path') {
    const k = drawn(deco.at, deco.dur, t);
    if (k <= 0) return null;
    const d = deco.points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    return <path d={d} pathLength={1} strokeDasharray={`${k} 1`} fill="none" stroke={colour} strokeWidth={deco.width} strokeLinecap="round" />;
  }
  if (deco.kind === 'frame') {
    const k = drawn(deco.at, deco.dur, t);
    if (k <= 0) return null;
    return <rect x={deco.x} y={deco.y} width={deco.w} height={deco.h} pathLength={1} strokeDasharray={`${k} 1`} fill="none" stroke={colour} strokeWidth={deco.width} />;
  }
  // a drop line: above its letter while it falls, fading once it has landed
  const p = screen.pieces[deco.piece];
  const pose = p && poseAt(p, screen.from, t);
  if (!pose) return null;
  const landed = p.at + p.dur;
  const fade = t < landed ? 1 : clamp(1 - (t - landed) / 0.5);
  if (fade <= 0) return null;
  const y1 = pose.y - p.size / 2;
  const y0 = Math.max(deco.top, y1 - deco.len);
  if (y1 <= y0) return null;
  return <line x1={pose.x} x2={pose.x} y1={y0} y2={y1} stroke={colour} strokeWidth={deco.width} opacity={0.8 * fade} />;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the fonts load once per page; the render waits for them before anything is measured
  const round = loadGoogleFont(o.font.round, { weight: String(ROUND_WEIGHT) });
  const bold = loadGoogleFont(o.font.bold, { weight: String(BOLD_WEIGHT) });
  const ready = useFontsReady(useMemo(() => Promise.all([round.ready, bold.ready]), [round.ready, bold.ready]));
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
            measure: (text, size) => measure(text, round.family, size, 0, false, ROUND_WEIGHT),
            measureBold: (text, size) => measure(text, bold.family, size, 0, false, BOLD_WEIGHT),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, round.family, bold.family],
  );
  if (!p) return null;
  const live = screensAt(p, t);
  if (!live.length) return null;
  const family = (piece: Piece) => (piece.font === 'bold' ? `"${bold.family}", "Arial Narrow", sans-serif` : `"${round.family}", sans-serif`);
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ screen, opacity }) => {
        // the words are dark while the picture is flipped light, else the artwork's word colour
        const colour = o.flip && screen.tone === 'light' ? o.ink : (colours?.word ?? '#ffffff');
        return (
          <AbsoluteFill key={screen.id} style={{ opacity }}>
            {screen.deco.length > 0 && (
              <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
                {screen.deco.map((d, i) => (
                  <DecoLine key={i} deco={d} screen={screen} t={t} colour={colour} />
                ))}
              </svg>
            )}
            {screen.pieces.map((piece, i) => {
              const pose = poseAt(piece, screen.from, t);
              if (!pose || pose.opacity <= 0) return null;
              return (
                <div
                  key={i}
                  style={{
                    position: 'absolute',
                    left: pose.x,
                    top: pose.y,
                    // a script the font lacks falls back to the system's font, never to boxes
                    fontFamily: family(piece),
                    fontWeight: piece.font === 'bold' ? BOLD_WEIGHT : ROUND_WEIGHT,
                    fontSize: piece.size,
                    lineHeight: 1,
                    whiteSpace: 'pre',
                    color: colour,
                    opacity: pose.opacity,
                    transform: `translate(-50%, -50%) rotate(${pose.rot.toFixed(2)}deg) scale(${pose.scale.toFixed(4)})`,
                  }}
                >
                  {piece.text}
                </div>
              );
            })}
          </AbsoluteFill>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS, picture: pictureOf } satisfies Typokinetic<Options>;
