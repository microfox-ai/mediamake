// particle-form: words gather out of particles that fly together into their letters, hold (a soft halo, a few
// drifting specks), and break back into particles, or fly on into the next word. What is where and when is plan.ts;
// where each particle is at a moment is particles.ts (closed-form paths, so any frame can be drawn first); the
// particles' targets are points read once per word off the style's own letters (sample.ts). This file draws the
// frame: the letters as real text (one element a letter, so each forms, breaks and is pushed on its own) and the
// particles on a canvas drawn fresh each frame, all inside the region.
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Region, Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options, type Shape } from './options';
import { behindWords, countOf, particlesAt, specksAt, targetsFromPoints, type Particle, type Target } from './particles';
import { edgeOf, letterPoseAt, liveAt, particleColourOf, plan, resolve, sweepPointAt, wholeWordsAt, type Unit } from './plan';
import { glyphPoints } from './sample';

/** Draws the particles of the frame: each a soft glow under a bright core, as a dot, a streak or a thin shard. */
const Particles: React.FC<{ region: Region; particles: Particle[]; colour: string; shape: Shape; point: { x: number; y: number; r: number } | null }> = ({
  region,
  particles,
  colour,
  shape,
  point,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.translate(-region.x, -region.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = colour;
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    for (const p of particles) {
      // the glow: a wider, faint copy under the core
      ctx.globalAlpha = Math.min(1, p.alpha) * 0.3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.min(1, p.alpha);
      if (shape === 'spark' && p.stretch > 1.05) {
        const len = p.r * p.stretch;
        const dx = Math.cos(p.angle) * len;
        const dy = Math.sin(p.angle) * len;
        ctx.lineWidth = p.r * 1.1;
        ctx.beginPath();
        ctx.moveTo(p.x - dx, p.y - dy);
        ctx.lineTo(p.x + dx * 0.3, p.y + dy * 0.3);
        ctx.stroke();
      } else if (shape === 'shard') {
        const c = Math.cos(p.angle);
        const s = Math.sin(p.angle);
        const L = p.r * 3.2;
        const W = p.r * 0.9;
        ctx.beginPath();
        ctx.moveTo(p.x + c * L, p.y + s * L);
        ctx.lineTo(p.x - s * W - c * L * 0.6, p.y + c * W - s * L * 0.6);
        ctx.lineTo(p.x + s * W - c * L * 0.4, p.y - c * W - s * L * 0.4);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (point) {
      // the sweeping point: a bright white-hot core fading out into a wide glow of the particles' colour
      const glow = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, point.r * 0.4);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.12, '#ffffff');
      glow.addColorStop(0.3, colour);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(point.x, point.y, point.r * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(point.x, point.y, point.r * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  return <canvas ref={ref} width={Math.ceil(region.width)} height={Math.ceil(region.height)} style={{ position: 'absolute', left: region.x, top: region.y, width: region.width, height: region.height }} />;
};

const Letters: React.FC<{ u: Unit; t: number; family: string; o: Options; word: string; glow: string }> = ({ u, t, family, o, word, glow }) => (
  <>
    {u.letters.map((l, i) => {
      const pose = letterPoseAt(u, l, t);
      if (!pose || pose.strength <= 0.003) return null;
      return (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: l.x,
            top: l.y,
            transform: pose.dx || pose.dy ? `translate(${pose.dx.toFixed(2)}px, ${pose.dy.toFixed(2)}px)` : undefined,
            // a script the font lacks falls back to the system's font, never to boxes
            fontFamily: `"${family}", sans-serif`,
            fontWeight: o.weight,
            fontSize: u.size,
            lineHeight: 1,
            whiteSpace: 'pre',
            color: word,
            opacity: pose.strength,
            filter: pose.blur > 0.3 ? `blur(${pose.blur.toFixed(2)}px)` : undefined,
            textShadow: o.halo ? `0 0 ${(u.size * 0.08).toFixed(1)}px ${glow}, 0 0 ${(u.size * 0.3).toFixed(1)}px ${glow}` : undefined,
          }}
        >
          {l.ch}
        </div>
      );
    })}
  </>
);

/** A colour with an alpha, from a #rgb or #rrggbb colour (any other colour is kept as it is). */
const withAlpha = (colour: string, alpha: number): string => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour.trim());
  if (!m) return colour;
  const hex = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured or read
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  // each unit's targets, read once off its own letters (the same on every frame)
  const targets = useMemo(() => new Map<string, Target[]>(), [p]);
  if (!p) return null;
  const targetsOf = (u: Unit): Target[] => {
    let known = targets.get(u.id);
    if (!known) {
      known = targetsFromPoints(u, glyphPoints(u, font.family, o.weight), countOf(o.particles.count, u.letters.length));
      targets.set(u.id, known);
    }
    return known;
  };
  const live = liveAt(p, t);
  if (!live.length) return null;
  const colour = particleColourOf(o, colours);
  const word = colours?.word ?? '#ffffff';
  const glow = withAlpha(colour, 0.35);
  const flying: Particle[] = [];
  let point: { x: number; y: number; r: number } | null = null;
  for (const u of live) {
    const k = p.units.indexOf(u);
    const prev = u.fromPrev && k > 0 ? { unit: p.units[k - 1], targets: targetsOf(p.units[k - 1]) } : null;
    flying.push(...particlesAt(p, u, targetsOf(u), prev, t), ...specksAt(p, u, t));
    point = point ?? sweepPointAt(u, t);
  }
  // a particle flying past a word that is whole passes behind it
  const particles = behindWords(flying, wholeWordsAt(p, t));
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(u => (
        <Letters key={u.id} u={u} t={t} family={font.family} o={o} word={word} glow={glow} />
      ))}
      <Particles region={region} particles={particles} colour={colour} shape={o.particles.shape} point={point} />
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
