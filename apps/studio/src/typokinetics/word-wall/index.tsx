// word-wall: each sung word becomes a wall of rows filling the region: the line so far stacked to read, the sung word
// in its own colour, and around it that word repeated edge to edge, scrolling, sliced and mirrored; the wall re-forms
// for the next word. Everything about what is where and when is in plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { arrived, edgeOf, leaving, plan, readPose, stripLeft, trusted, wallAt, type EchoRow, type StylePlan, type Wall } from './plan';

/** How much a repeat row shows, by its look. */
// the repeats stand near the words' weight, so the wall is plainly a wall; the row to read stays apart by its colour and
// by standing still while every repeat slides
const SHOWS: Record<EchoRow['look'], number> = { dim: 0.55, outline: 1, solid: 0.8 };

/** A clip that keeps the band between `top`% and `bottom`% of a row cut away, and `left`/`right`% from the sides. */
const inset = (top: number, right: number, bottom: number, left: number) => `inset(${top.toFixed(2)}% ${right.toFixed(2)}% ${bottom.toFixed(2)}% ${left.toFixed(2)}%)`;

const Echo: React.FC<{ e: EchoRow; wall: Wall; p: StylePlan; t: number; colour: string; family: string; weight: number }> = ({ e, wall, p, t, colour, family, weight }) => {
  const k = arrived(wall, t);
  const gone = leaving(wall, t);
  // it slides in from its side as the wall re-forms, and rushes on out of the slice as the wall leaves
  const dx = e.side * p.box.width * 0.6 * (1 - k) + (p.slice ? e.side * gone * p.box.width * 0.25 : 0);
  const cutTop = e.cut === 'bottom' ? 50 : 0;
  const cutBottom = e.cut === 'top' ? 50 : 0;
  const collapse = p.slice ? gone * 50 : 0;
  // a mirror comes with the sung word it flips
  const hero = wall.read[wall.read.length - 1];
  const withHero = e.kind === 'mirror' && hero ? readPose(wall, hero, t).shown : 1;
  // under a word on top the repeats stand further back, and those it covers furthest, so the word reads over them
  const opacity = Math.min(1, SHOWS[e.look] * (e.kind === 'mirror' ? 1.25 : 1) * (e.behind ? 0.25 : p.onTop ? 0.6 : 1)) * (p.slice ? 1 : 1 - gone) * withHero;
  if (opacity <= 0) return null;
  const blur = p.blur && k < 1 ? (1 - k) * e.size * 0.08 : 0;
  const letters: React.CSSProperties =
    e.look === 'outline' ? { color: 'transparent', WebkitTextStroke: `${Math.max(1.5, e.size * 0.03).toFixed(2)}px ${colour}` } : { color: colour };
  const flip = e.kind === 'mirror' ? ' scaleY(-1)' : '';
  const left = e.kind === 'mirror' ? e.x : stripLeft(e, t);
  return (
    <div
      style={{
        position: 'absolute',
        left: left + dx,
        top: e.y,
        height: e.size,
        width: e.period * e.copies,
        fontFamily: family,
        fontWeight: weight,
        fontSize: e.size,
        lineHeight: 1,
        whiteSpace: 'pre',
        opacity,
        clipPath: inset(Math.max(cutTop, collapse), 0, Math.max(cutBottom, collapse), 0),
        transform: `skewX(${(-e.slant).toFixed(2)}deg)${flip}`,
        filter: blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : undefined,
        ...letters,
      }}
    >
      {Array.from({ length: e.copies }, (_, i) => (
        <span key={i} style={{ position: 'absolute', left: i * e.period, top: 0 }}>
          {e.text}
        </span>
      ))}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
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
  const wall = wallAt(p, t);
  if (!wall) return null;
  const gone = leaving(wall, t);
  if (gone >= 1) return null;
  // a script the font lacks falls back to the system's font, never to boxes
  const family = `"${font.family}", "Arial Black", sans-serif`;
  const word = colours?.word ?? '#ffffff';
  const hero = colours?.hero ?? o.heroColour;
  const echo = o.echoColour.trim() || word;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {wall.echoes.map((e, i) => (
        <Echo key={`${wall.id}-e${i}`} e={e} wall={wall} p={p} t={t} colour={echo} family={family} weight={o.weight} />
      ))}
      {wall.read.map(r => {
        const pose = readPose(wall, r, t);
        // a new row wipes in from its side; every row slices to a line (or fades) as the wall leaves
        const hidden = (1 - pose.shown) * 100;
        const collapse = p.slice ? gone * 50 : 0;
        return (
          <div
            key={r.key}
            style={{
              position: 'absolute',
              left: r.x,
              top: pose.y,
              width: r.w,
              height: r.size,
              textAlign: 'center',
              fontFamily: family,
              fontWeight: o.weight,
              fontSize: r.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: r.hero ? hero : word,
              opacity: p.slice ? 1 : 1 - gone,
              clipPath: inset(collapse, r.wipe < 0 ? hidden : 0, collapse, r.wipe > 0 ? hidden : 0),
              transform: wall.slant ? `skewX(${(-wall.slant).toFixed(2)}deg)` : undefined,
            }}
          >
            {r.text}
          </div>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
