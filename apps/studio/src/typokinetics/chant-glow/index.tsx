// chant-glow: a line at a time, set whole at half opacity; each word fades up to full as it is sung, its letters'
// dust condensing into it through a soft heat haze and a warm glow swelling on it, then the screen eases back to
// half. Like comet-streak's hero word, with no comet head, tail or lens flare. What is where and when is in plan.ts,
// the dust in dust.ts; this file draws them at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { likeDefaults } from '../options';
import { hash } from '../random';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { dustAt, dustLive, grainsOf, grainStep } from './dust';
import { glyphPoints } from './glyphs';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, plan, screensAt, wordAt, type Screen, type StylePlan, type Word } from './plan';

/** A colour at an opacity, whatever form the colour is written in. */
const withAlpha = (colour: string, a: number) => `color-mix(in srgb, ${colour} ${(Math.max(0, Math.min(1, a)) * 100).toFixed(1)}%, transparent)`;

const GlowWord: React.FC<{ p: StylePlan; s: Screen; w: Word; t: number; family: string; seed: string }> = ({ p, s, w, t, family, seed }) => {
  const o = p.options;
  const { width, height } = useVideoConfig();
  const state = wordAt(p, s, w, t);
  const live = state.screen > 0 && dustLive(w.start, o.dust, t);
  const step = grainStep(o.dust, s.size);
  // the grains, read from the word's own letters once and kept for the word
  const grains = useMemo(
    () => (o.dust.on ? grainsOf(glyphPoints(w.text, family, o.weight, s.size, step), seed, s.size, Math.max(0, Math.min(1, o.dust.stray))) : []),
    [o.dust.on, o.dust.stray, o.weight, w.text, family, s.size, step, seed],
  );
  if (state.opacity <= 0) return null;
  const sh = o.shadow;
  const filters = [
    sh.opacity > 0 ? `drop-shadow(0 ${sh.y}px ${sh.blur * 2}px ${withAlpha('#000000', sh.opacity)})` : '',
    // the glow lies round the words and their shadow, as the chant's did
    state.glow > 0.002 ? `drop-shadow(0 0 ${o.glow.radius * 2}px ${withAlpha(o.colour.glow, state.glow)})` : '',
  ].filter(Boolean);
  const dots = live ? dustAt(grains, w, o.dust, t) : [];
  const id = `cg-${hash(seed)}`;
  const k = s.size / 92;
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: w.x,
          top: w.y,
          // a script the font lacks falls back to the system's font, never to boxes
          fontFamily: `"${family}", sans-serif`,
          fontWeight: o.weight,
          fontSize: s.size,
          lineHeight: 1,
          whiteSpace: 'pre',
          color: o.colour.word,
          opacity: state.opacity,
          filter: filters.length ? filters.join(' ') : undefined,
        }}
      >
        {w.text}
      </div>
      {dots.length > 0 && (
        <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', mixBlendMode: 'screen', opacity: state.screen }}>
          {o.dust.haze > 0 && (
            <defs>
              {/* the comet's heat haze: smooth low-frequency displacement, a sideways blur, a wider bloom */}
              <filter
                id={`${id}-haze`}
                filterUnits="userSpaceOnUse"
                x={w.x - 200 * k}
                y={w.y - 120 * k}
                width={w.w + 420 * k}
                height={s.size * 2 + 240 * k}
                colorInterpolationFilters="sRGB"
              >
                <feTurbulence type="fractalNoise" baseFrequency="0.009 0.035" numOctaves={2} seed={hash(seed) % 997} result="noise" />
                <feDisplacementMap in="SourceGraphic" in2="noise" scale={o.dust.haze * k} xChannelSelector="R" yChannelSelector="G" result="warped" />
                <feGaussianBlur in="warped" stdDeviation={`${o.dust.blur * k} ${o.dust.blur * k * 0.35}`} result="soft" />
                <feGaussianBlur in="warped" stdDeviation={o.dust.blur * k * 3.2} result="bloom" />
                <feMerge>
                  <feMergeNode in="bloom" />
                  <feMergeNode in="soft" />
                  <feMergeNode in="soft" />
                </feMerge>
              </filter>
            </defs>
          )}
          <g filter={o.dust.haze > 0 ? `url(#${id}-haze)` : undefined}>
            {dots.map((d, i) => (
              <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={d.warm ? o.colour.spark : '#ffffff'} opacity={d.opacity} />
            ))}
          </g>
        </svg>
      )}
    </>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => likeDefaults(DEFAULTS, optionsOf(options)), [optionsKey]);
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
  const live = screensAt(p, t);
  if (!live.length) return null;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(s => s.words.map((w, i) => <GlowWord key={`${s.id}-${i}`} p={p} s={s} w={w} t={t} family={font.family} seed={`${s.id}-${i}-${w.text}`} />))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
