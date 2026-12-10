// line-build: a small line, centred in one place, builds word by word as it is sung and holds; marked words land
// bigger, in colour, with a glow or in a second face; the line clears as the next one's first word comes. Everything
// about what is where and when is in plan.ts; this file draws the plan at the frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { likeDefaults } from '../options';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { checked, edgeOf, HERO_MARK, plan, posesAt, type Pose } from './plan';

const FALLBACK_WORD = '#ffffff';
const sameColour = (a: string, b: string) => a.replace(/\s+/g, '').toLowerCase() === b.replace(/\s+/g, '').toLowerCase();

/** The soft dark shadow that keeps small words readable on a light picture, in em so it scales with the word. */
const shadeOf = (shade: number): string | undefined =>
  shade > 0 ? `0 0.04em 0.14em rgba(0,0,0,${(0.6 * shade).toFixed(2)}), 0 0 0.4em rgba(0,0,0,${(0.4 * shade).toFixed(2)})` : undefined;

/** The halo of a word: layers of text-shadow in one colour, in em. */
const haloOf = (colour: string): string => `0 0 0.12em ${colour}, 0 0 0.3em ${colour}, 0 0 0.65em ${colour}, 0 0 1.2em ${colour}`;

const Word: React.FC<{ pose: Pose; o: Options; family: string; heroFamily: string; word: string; hero: string }> = ({ pose, o, family, heroFamily, word, hero }) => {
  const { word: w, opacity, scale, blur, dx, bloom } = pose;
  const swap = w.hero && !!o.hero.font;
  const colour = w.hero && o.hero.colour ? hero : word;
  const halo = w.hero ? o.hero.glow : o.glow;
  const haloColour = w.hero && o.hero.colour ? hero : word;
  const face: React.CSSProperties = {
    // a script the font lacks falls back to the system's font, never to boxes
    fontFamily: `"${swap ? heroFamily : family}", sans-serif`,
    fontWeight: swap ? o.hero.weight : o.weight,
    fontStyle: swap && o.hero.italic ? 'italic' : 'normal',
    fontSize: w.size,
    lineHeight: 1,
    whiteSpace: 'pre',
    textAlign: 'center',
    position: 'absolute',
    left: 0,
    top: 0,
    width: w.w,
  };
  return (
    <div
      style={{
        position: 'absolute',
        left: w.x + dx,
        top: w.y,
        width: w.w,
        height: w.size,
        opacity,
        transform: `scale(${scale.toFixed(4)})`,
        transformOrigin: '50% 50%',
        filter: blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : undefined,
      }}
    >
      {halo > 0 && (
        <div style={{ ...face, color: 'transparent', textShadow: haloOf(haloColour), opacity: Math.min(1, halo * bloom * (w.hero ? 1.2 : 1.1)) }}>{w.text}</div>
      )}
      <div style={{ ...face, color: colour, textShadow: shadeOf(o.shade) }}>{w.text}</div>
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => checked(likeDefaults(DEFAULTS, optionsOf(options))), [optionsKey]);
  // the fonts load once per page; the render waits for them before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const heroFont = o.hero.font ? loadGoogleFont(o.hero.font, { weight: String(o.hero.weight), style: o.hero.italic ? 'italic' : 'normal' }) : font;
  const fontsDone = useMemo(() => Promise.all([font.ready, heroFont.ready]), [font, heroFont]);
  const ready = useFontsReady(fontsDone);
  const { fps } = useVideoConfig();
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
            // a text led by the hero mark is measured in the hero face
            measure: (text, size) =>
              text.startsWith(HERO_MARK) ? measure(text.slice(1), heroFont.family, size, 0, o.hero.italic, o.hero.weight) : measure(text, font.family, size, 0, false, o.weight),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, heroFont.family],
  );
  if (!p) return null;
  const live = posesAt(p, t);
  if (!live.length) return null;
  const word = colours?.word ?? FALLBACK_WORD;
  // the hero colour is the video's, or the style's own; never the same colour as the words
  const hero = colours?.hero && !sameColour(colours.hero, word) ? colours.hero : o.hero.tint;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(pose => (
        <Word key={`${pose.screen.id}-${pose.word.row}-${pose.word.x.toFixed(1)}-${pose.word.from.toFixed(3)}`} pose={pose} o={o} family={font.family} heroFamily={heroFont.family} word={word} hero={hero} />
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
