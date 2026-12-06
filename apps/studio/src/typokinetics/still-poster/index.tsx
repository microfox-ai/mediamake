// still-poster: each line set as a poster lockup (a big key word, the small words fitted around it in a second face)
// that barely moves while it holds and dissolves into the next. Everything about what is where and when is in
// plan.ts and the lockups in layouts/; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import type { FaceName } from './layouts/common';
import { DEFAULTS, type Face, type Options } from './options';
import { arrivedAt, breathAt, edgeOf, pairingOf, plan, resolve, screensAt, shiftsAt, type Placed, type Screen, type StylePlan } from './plan';

/** A slow glow swells and fades over this many seconds. */
const GLOW_TIME = 4.2;

type Look = { faces: Record<FaceName, Face & { family: string }>; o: Options; word: string; hero: string; accent: string };

const colourOf = (pc: Placed, look: Look): string => {
  const { o } = look;
  if (o.tint === 'cycle') return o.palette[pc.row % o.palette.length];
  return pc.key && o.tint === 'hero' ? look.hero : look.word;
};

/** One piece of a poster: its text in its face, shifted sideways inside its own box while a glitch lasts. */
const PieceView: React.FC<{ pc: Placed; look: Look; shift: number; glow: number }> = ({ pc, look, shift, glow }) => {
  const f = look.faces[pc.face];
  const colour = colourOf(pc, look);
  const { o } = look;
  const outline = pc.key && o.hero.look === 'outline';
  const gradient = pc.key && o.hero.fill === 'gradient' && !outline;
  const glowPx = glow > 0 ? pc.size * 0.16 * glow : 0;
  const shadows = [outline ? '' : '0 0.03em 0.16em rgba(0,0,0,0.45)', glowPx > 0.5 ? `0 0 ${glowPx.toFixed(1)}px ${colour}` : ''].filter(Boolean).join(', ');
  const text: React.CSSProperties = {
    // a script the font lacks falls back to the system's font, never to boxes
    fontFamily: `"${f.family}", sans-serif`,
    fontWeight: f.weight,
    fontStyle: f.italic ? 'italic' : 'normal',
    fontSize: pc.size,
    letterSpacing: `${f.tracking}em`,
    lineHeight: 1,
    whiteSpace: 'pre',
    color: outline || gradient ? 'transparent' : colour,
    WebkitTextStroke: outline ? `${Math.max(1.2, pc.size * 0.022).toFixed(2)}px ${colour}` : undefined,
    backgroundImage: gradient ? `linear-gradient(180deg, ${colour} 15%, ${look.accent} 95%)` : undefined,
    WebkitBackgroundClip: gradient ? 'text' : undefined,
    backgroundClip: gradient ? 'text' : undefined,
    textShadow: gradient ? undefined : shadows || undefined,
    filter: gradient && glowPx > 0.5 ? `drop-shadow(0 0 ${glowPx.toFixed(1)}px ${colour})` : undefined,
  };
  if (!shift)
    return (
      <div style={{ position: 'absolute', left: pc.x, top: pc.y, width: pc.w + pc.size * 0.2, height: pc.size, ...text }}>
        {pc.text}
      </div>
    );
  // a glitch: the row slides inside its own box and wraps round, as a poster's rows jump in a glitch
  const gap = pc.size * 0.3;
  const span = pc.w + gap;
  return (
    <div style={{ position: 'absolute', left: pc.x, top: pc.y, width: pc.w, height: pc.size, overflow: 'hidden' }}>
      {[shift, shift - Math.sign(shift) * span].map((dx, i) => (
        <div key={i} style={{ position: 'absolute', left: dx, top: 0, width: pc.w + pc.size * 0.2, height: pc.size, ...text }}>
          {pc.text}
        </div>
      ))}
    </div>
  );
};

const Poster: React.FC<{ p: StylePlan; screen: Screen; opacity: number; t: number; look: Look; frameW: number; frameH: number }> = ({ p, screen, opacity, t, look, frameW, frameH }) => {
  const { o } = look;
  const s = breathAt(p, screen, t);
  const shifts = shiftsAt(screen, t);
  const glow = o.glow > 0 ? o.glow * (0.55 + 0.45 * Math.sin((2 * Math.PI * (t - screen.from)) / GLOW_TIME)) : 0;
  const blur = o.fade.blur > 0 ? o.fade.blur * 0.12 * Math.max(...screen.pieces.map(pc => pc.size)) * (1 - arrivedAt(screen, t)) : 0;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: frameW,
        height: frameH,
        opacity,
        transform: `rotate(${screen.tilt}deg) scale(${s.toFixed(5)})`,
        transformOrigin: `${screen.cx}px ${screen.cy}px`,
        filter: blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : undefined,
      }}
    >
      {screen.pieces.map((pc, i) => (
        <PieceView key={i} pc={pc} look={look} shift={shifts.get(i) ?? 0} glow={glow} />
      ))}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  const pairing = pairingOf(o);
  // both faces load once per page; the render waits for them before anything is measured
  const heroFont = loadGoogleFont(pairing.hero.font, { weight: String(pairing.hero.weight), style: pairing.hero.italic ? 'italic' : 'normal' });
  const smallFont = loadGoogleFont(pairing.small.font, { weight: String(pairing.small.weight), style: pairing.small.italic ? 'italic' : 'normal' });
  const both = useMemo(() => Promise.all([heroFont.ready, smallFont.ready]), [heroFont, smallFont]);
  const ready = useFontsReady(both);
  const { fps, width: frameW, height: frameH } = useVideoConfig();
  const t = useSongTime();
  const faces = useMemo(
    () => ({ hero: { ...pairing.hero, family: heroFont.family }, small: { ...pairing.small, family: smallFont.family } }),
    [pairing, heroFont.family, smallFont.family],
  );
  const p = useMemo(
    () =>
      ready
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            measure: (text, size) => measure(text, faces.small.family, size, faces.small.tracking, faces.small.italic, faces.small.weight),
            measureFace: (face, text, size) => {
              const f = faces[face];
              return measure(text, f.family, size, f.tracking, f.italic, f.weight);
            },
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, faces],
  );
  if (!p) return null;
  const live = screensAt(p, t);
  if (!live.length) return null;
  const word = o.colour.word || colours?.word || '#ffffff';
  const hero = o.colour.hero || colours?.hero || word;
  const look: Look = { faces, o, word, hero, accent: colours?.accent || '#ff3b2f' };
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ screen, opacity }) => (
        <Poster key={screen.id} p={p} screen={screen} opacity={opacity} t={t} look={look} frameW={frameW} frameH={frameH} />
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
