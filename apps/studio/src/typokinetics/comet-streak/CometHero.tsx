// One hero word arriving as a comet: a white-hot head with a blue tail flies across left to right at `comet.speed`
// px/s, the letters condense out of dust behind it (points sampled from the glyphs, swept along by the head and
// settling into place), a few grains drift off, and where the head leaves the word it flares in fire colours.
// The comet is done before the word is sung: it stands whole `LEAD` s ahead of its first syllable.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { useHit } from '../../kit/hooks';
import { measure } from '../../kit/measure';
import type { HeroEffectProps } from '../types';
import { cometOptions, cometTimes, fontName, hash, rng } from './timing';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = (k: number) => 1 - Math.pow(1 - clamp(k), 3);

/** Points inside the glyphs of `text` (relative to its left edge and baseline), every `step` px. */
const glyphPoints = (text: string, family: string, weight: number | undefined, size: number, step: number): [number, number][] => {
  if (typeof document === 'undefined') return [];
  const pad = Math.ceil(size * 0.2);
  const w = Math.ceil(measure(text, family, size, 0, false, weight)) + pad * 2;
  const h = Math.ceil(size * 1.5);
  const base = Math.round(size * 1.05);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return [];
  ctx.font = `${weight ? `${weight} ` : ''}${size}px "${family}"`;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, pad, base);
  const data = ctx.getImageData(0, 0, w, h).data;
  const pts: [number, number][] = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (data[(y * w + x) * 4 + 3] > 140) pts.push([x - pad, y - base]);
  return pts;
};

/**
 * `options` may carry any of the style's options (`comet` in part, `colours`, `font` for the weight) and `seed`,
 * which picks the grains. `colours.hero` fills the word and `colours.accent`, when given, is its glow.
 *
 * It draws on the whole frame and does not keep to a region: the head starts `comet.approach` px left of the word,
 * the tail reaches up to `comet.tail` px behind the head, the lens line 420 px to each side of it, and the flare
 * past the word's right edge. The style that draws it must clip it to its region (`RegionClip` in region.tsx).
 */
export const CometHero: React.FC<HeroEffectProps> = ({ text, x, baseline, size, family, start, t, colours, options }) => {
  const { width: frameW, height: frameH } = useVideoConfig();
  const o = cometOptions(options);
  const { speed, approach, tail: tailMax, settle, haze, hazeBlur } = o.comet;
  const palette = { ...o.colours!, hero: colours.hero, glow: colours.accent ?? o.colours!.glow };
  const weight = o.font ? fontName(o.font).weight : undefined;
  const seed = typeof options?.seed === 'string' ? options.seed : `${text}@${start}`;
  const kick = useHit('kick', 8);
  const width = measure(text, family, size, 0, false, weight);
  const u = { x, baseline, size, width, start };

  const step = Math.max(3, Math.round(size / 30));
  const pts = useMemo(() => glyphPoints(text, family, weight, size, step), [text, family, weight, size, step]);
  // each grain: where it starts (swept ahead of the head), its colour, and whether it drifts off after settling
  const grains = useMemo(() => {
    const r = rng(hash(seed));
    return pts.map(([px, py]) => ({
      px,
      py,
      dx: 14 + r() * 70,
      dy: (r() - 0.5) * 2 * (18 + r() * 26),
      rad: 0.9 + r() * 1.5,
      blue: r() < 0.35,
      // some of the dust drifts off once the word stands, so the sparkle (and its haze) lingers a moment
      stray: r() < 0.2,
      vx: -30 - r() * 140,
      vy: (r() - 0.65) * 130,
      life: 0.4 + r() * 0.6,
    }));
  }, [pts, seed]);

  const { t0, atRight } = cometTimes(u, speed, approach, settle);
  const xStart = u.x - approach;
  const overshoot = 140;
  const tStop = atRight + overshoot / speed;
  const headX = xStart + speed * (Math.min(t, tStop) - t0);
  const y = u.baseline - u.size * 0.32;
  const headOn = t >= t0 ? clamp(1 - (t - tStop) / 0.09) : 0;
  // where the solid letters have formed: a little behind the grains that are settling
  const revealX = xStart + speed * (t - t0) - speed * settle * 0.65;
  const formed = t >= atRight + settle;
  const flareAge = t - atRight;
  const flare = flareAge >= 0 && flareAge < 0.22 ? 1 - flareAge / 0.22 : 0;
  // the formed hero holds a soft glow, brighter for a moment as the flare goes off, and on the kicks
  const glow = 0.48 + 0.4 * flare + 0.12 * kick;

  const tail = Math.max(0, Math.min(tailMax, headX - xStart));
  const id = `cm-${hash(seed)}`;
  return (
    <>
      {/* the letters, revealed behind the head */}
      <svg width={frameW} height={frameH} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        <defs>
          <clipPath id={`${id}-clip`}>
            <rect x={u.x - 40} y={u.baseline - u.size * 1.4} width={formed ? u.width + 80 : Math.max(0, revealX - (u.x - 40))} height={u.size * 2} />
          </clipPath>
          <filter id={`${id}-glow`} x="-20%" y="-60%" width="140%" height="220%">
            <feDropShadow dx="0" dy="0" stdDeviation={8} floodColor={palette.glow} floodOpacity={clamp(glow)} />
          </filter>
        </defs>
        <text
          x={u.x}
          y={u.baseline}
          fontFamily={family}
          fontWeight={weight}
          fontSize={u.size}
          fill={palette.hero}
          clipPath={`url(#${id}-clip)`}
          filter={`url(#${id}-glow)`}
          style={{ whiteSpace: 'pre' }}
        >
          {text}
        </text>
      </svg>
      {/* the dust, the streak and the flare, added as light */}
      <svg width={frameW} height={frameH} style={{ position: 'absolute', inset: 0, overflow: 'visible', mixBlendMode: 'screen' }}>
        <defs>
          <linearGradient id={`${id}-tail`} x1={headX - tail} y1="0" x2={headX} y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={palette.tail} stopOpacity={0} />
            <stop offset="0.6" stopColor={palette.tail} stopOpacity={0.7} />
            <stop offset="0.92" stopColor="#ffffff" stopOpacity={1} />
            <stop offset="1" stopColor="#ffffff" stopOpacity={1} />
          </linearGradient>
          <linearGradient id={`${id}-lens`} x1={headX - 420} y1="0" x2={headX + 420} y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={palette.spark} stopOpacity={0} />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity={0.8} />
            <stop offset="1" stopColor={palette.spark} stopOpacity={0} />
          </linearGradient>
          <radialGradient id={`${id}-flare`}>
            <stop offset="0" stopColor="#ffffff" stopOpacity={1} />
            <stop offset="0.25" stopColor={palette.flare[0]} stopOpacity={0.8} />
            <stop offset="0.6" stopColor={palette.flare[1]} stopOpacity={0.35} />
            <stop offset="1" stopColor={palette.flare[1]} stopOpacity={0} />
          </radialGradient>
          <filter id={`${id}-soft`} x="-50%" y="-300%" width="200%" height="700%">
            <feGaussianBlur stdDeviation={5} />
          </filter>
          <filter id={`${id}-wide`} x="-50%" y="-500%" width="200%" height="1100%">
            <feGaussianBlur stdDeviation={16} />
          </filter>
          {/* the sparkle's distortion: a smooth heat haze (low-frequency noise, never a fine grain, which reads as
              pixelated), then a sideways blur along the flight, with a wider bloom */}
          <filter
            id={`${id}-haze`}
            filterUnits="userSpaceOnUse"
            x={xStart - 260}
            y={y - 300}
            width={u.width + approach + 860}
            height={600}
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence type="fractalNoise" baseFrequency="0.009 0.035" numOctaves={2} seed={hash(seed) % 997} result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale={haze} xChannelSelector="R" yChannelSelector="G" result="warped" />
            <feGaussianBlur in="warped" stdDeviation={`${hazeBlur} ${hazeBlur * 0.35}`} result="soft" />
            <feGaussianBlur in="warped" stdDeviation={hazeBlur * 3.2} result="bloom" />
            <feMerge>
              <feMergeNode in="bloom" />
              <feMergeNode in="soft" />
              <feMergeNode in="soft" />
            </feMerge>
          </filter>
        </defs>
        <g filter={haze > 0 ? `url(#${id}-haze)` : undefined}>
          {grains.map((g, i) => {
            const tx = u.x + g.px;
            const ty = u.baseline + g.py;
            const tp = t0 + (tx - xStart) / speed;
            const a = (t - tp) / settle;
            if (a < 0) return null;
            if (a < 1) {
              const e = easeOut(a);
              const op = clamp(a * 5) * (a > 0.7 ? 1 - ((a - 0.7) / 0.3) * 0.8 : 1);
              return <circle key={i} cx={tx + g.dx * (1 - e)} cy={ty + g.dy * (1 - e)} r={g.rad} fill={g.blue ? palette.spark : '#ffffff'} opacity={op} />;
            }
            if (!g.stray) return null;
            const age = (a - 1) * settle;
            if (age > g.life) return null;
            const k = age / g.life;
            return <circle key={i} cx={tx + g.vx * age} cy={ty + g.vy * age} r={g.rad * (1 - 0.5 * k)} fill={palette.spark} opacity={0.9 * (1 - k)} />;
          })}
          {headOn > 0 && (
            <g opacity={headOn}>
              {/* the tail: a wide glow, then a white-hot core that thins to nothing */}
              <polygon points={`${headX},${y - 14} ${headX - tail},${y - 2} ${headX - tail},${y + 2} ${headX},${y + 14}`} fill={`url(#${id}-tail)`} filter={`url(#${id}-wide)`} opacity={0.9} />
              <polygon points={`${headX},${y - 4.6} ${headX - tail},${y - 0.5} ${headX - tail},${y + 0.5} ${headX},${y + 4.6}`} fill={`url(#${id}-tail)`} />
              {/* a thin lens line through the head */}
              <rect x={headX - 420} y={y - 1} width={840} height={2} fill={`url(#${id}-lens)`} opacity={0.75} />
              <circle cx={headX} cy={y} r={52} fill={palette.glow} opacity={0.6} filter={`url(#${id}-wide)`} />
              <circle cx={headX} cy={y} r={16} fill="#ffffff" opacity={0.95} filter={`url(#${id}-soft)`} />
              <circle cx={headX} cy={y} r={7} fill="#ffffff" />
            </g>
          )}
          {flare > 0 && <circle cx={u.x + u.width + 6} cy={y} r={30 + 80 * (1 - flare)} fill={`url(#${id}-flare)`} opacity={flare} />}
        </g>
      </svg>
    </>
  );
};
