// typewriter: small text types itself on letter by letter behind a cursor, in time with the song; a line that comes too
// soon types on the row below; a short marked line with room stands as a big stack out of a blur. Everything about what
// is where and when is in plan.ts; this file draws the plan at the frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { likeDefaults } from '../options';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { BOLD_MARK, checked, drawAt, edgeOf, plan, type WordDraw } from './plan';

/** The faces: a family and its regular and bold weights. */
const FACES: Record<string, { family: string; regular: number; bold: number }> = {
  sans: { family: 'Poppins', regular: 500, bold: 800 },
  mono: { family: 'IBM Plex Mono', regular: 500, bold: 700 },
};
const FALLBACK_WORD = '#ffffff';
/** The cycle's other two colours, after the word colour: a light blue and a light green. */
const CYCLE = ['#6ec8ff', '#7dff8f'];
const sameColour = (a: string, b: string) => a.replace(/\s+/g, '').toLowerCase() === b.replace(/\s+/g, '').toLowerCase();

/** A colour at an opacity, for a hex colour; any other colour as it is. */
const withAlpha = (colour: string, a: number): string => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour.trim());
  if (!m) return colour;
  const h = m[1].length === 3 ? [...m[1]].map(ch => ch + ch).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${a.toFixed(2)})`;
};

/**
 * The letters' shadows, in em so they scale: a soft dark shadow right under them first (drawn on top), so the glow
 * behind never lowers their contrast, then the glow in their own colour.
 */
const shadowOf = (colour: string, glow: number): string => {
  const dark = '0 0 0.05em rgba(0,0,0,0.7), 0 0.03em 0.14em rgba(0,0,0,0.55)';
  return glow > 0 ? `${dark}, 0 0 ${(0.3 * glow).toFixed(3)}em ${withAlpha(colour, 0.75 * glow)}, 0 0 ${(0.8 * glow).toFixed(3)}em ${withAlpha(colour, 0.5 * glow)}` : dark;
};

const Word: React.FC<{ d: WordDraw; family: string; weight: number; colour: string; glow: number; glitch: number }> = ({ d, family, weight, colour, glow, glitch }) => {
  const w = d.word;
  const text = w.letters.slice(0, d.shown).join('');
  const face: React.CSSProperties = {
    position: 'absolute',
    left: d.x + d.dx,
    top: d.y,
    // a script the font lacks falls back to the system's font, never to boxes
    fontFamily: `"${family}", sans-serif`,
    fontWeight: weight,
    fontSize: w.size,
    lineHeight: 1,
    whiteSpace: 'pre',
    color: colour,
    textShadow: shadowOf(colour, glow),
    opacity: d.opacity,
    filter: d.blur > 0.3 ? `blur(${d.blur.toFixed(2)}px)` : undefined,
  };
  if (glitch <= 0) return <div style={face}>{text}</div>;
  // the glitch: the word in three bands, each pushed sideways its own way
  const bands = [0, 1, 2].map(i => {
    const shift = ((((w.flat + 1) * (i + 3) * 7919) % 100) / 100 - 0.5) * 0.5 * w.size * glitch;
    return (
      <div key={i} style={{ ...face, left: d.x + d.dx + shift, clipPath: `inset(${(i * 100) / 3}% 0 ${100 - ((i + 1) * 100) / 3}% 0)` }}>
        {text}
      </div>
    );
  });
  return <>{bands}</>;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => checked(likeDefaults(DEFAULTS, optionsOf(options))), [optionsKey]);
  const face = FACES[o.face] ?? FACES.sans;
  // both weights load once per page; the render waits for them before anything is measured
  const regular = loadGoogleFont(face.family, { weight: String(face.regular) });
  const bold = loadGoogleFont(face.family, { weight: String(face.bold) });
  const fontsDone = useMemo(() => Promise.all([regular.ready, bold.ready]), [regular, bold]);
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
            // a text led by the bold mark is measured in the bold weight
            measure: (text, size) =>
              text.startsWith(BOLD_MARK) ? measure(text.slice(1), bold.family, size, 0, false, face.bold) : measure(text, regular.family, size, 0, false, face.regular),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, regular.family, bold.family, face.bold, face.regular],
  );
  if (!p) return null;
  const d = drawAt(p, t);
  if (!d.words.length && !d.cursors.some(c => c.on)) return null;
  const word = colours?.word ?? FALLBACK_WORD;
  // the key colour is the video's hero colour, or the style's own; never the same colour as the words
  const key = colours?.hero && !sameColour(colours.hero, word) ? colours.hero : o.key;
  const tintOf = (tint: number) => (o.tint === 'cycle' && tint > 0 ? CYCLE[tint - 1] : word);
  const glitchOf = new Map(d.glitch.map(g => [g.page, g.k]));
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {d.words.map(x => (
        <Word
          key={`${x.page.id}-${x.k}`}
          d={x}
          family={regular.family}
          weight={x.word.bold ? face.bold : face.regular}
          colour={x.word.key ? key : tintOf(x.page.tint)}
          glow={o.glow}
          glitch={glitchOf.get(x.page) ?? 0}
        />
      ))}
      {d.cursors
        .filter(c => c.on)
        .map(c => (
          <div
            key={`${c.page.id}-cursor`}
            style={{ position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h, background: tintOf(c.page.tint), boxShadow: `0 0 ${(0.25 * o.glow * c.page.size).toFixed(1)}px ${withAlpha(tintOf(c.page.tint), 0.6 * o.glow)}` }}
          />
        ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
