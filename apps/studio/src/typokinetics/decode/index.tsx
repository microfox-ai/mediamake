// decode: a line at a time. Each letter flips through other glyphs (or rolls like a slot reel) and lands as itself,
// the front crossing the line from one side; the line reads normally while it stands; it scrambles away, or the next
// line decodes over it in place. Everything about what is where and when is in plan.ts; this file draws that for the
// current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, letterStateAt, liveAt, plan, resolve, scrambleColourOf, stepGlyph, stripAt, type Letter, type Unit } from './plan';

const LetterView: React.FC<{ c: Letter; unit: Unit; t: number; o: Options; family: string; word: string; scramble: string }> = ({ c, unit, t, o, family, word, scramble }) => {
  const s = letterStateAt(c, t);
  if (s.kind === 'blank' || (c.kind === 'keep' && (s.kind !== 'real' || !c.ch.trim()))) return null;
  const size = unit.size;
  const base: React.CSSProperties = {
    position: 'absolute',
    fontFamily: `"${family}", sans-serif`,
    fontWeight: o.weight,
    fontSize: size,
    letterSpacing: `${o.tracking}em`,
    textAlign: 'center',
    whiteSpace: 'pre',
    textShadow: '0 0.03em 0.14em rgba(0,0,0,0.45)',
  };
  if (s.kind === 'real' || (s.kind === 'scramble' && o.scramble === 'glyphs')) {
    const text = s.kind === 'real' ? c.ch : stepGlyph(c, t, o.glyphs, s.dir);
    return (
      <div style={{ ...base, left: c.x, top: c.y, width: c.w, lineHeight: 1, color: s.kind === 'real' ? word : scramble }}>
        {text}
      </div>
    );
  }
  // a roll or a reel: the slot is clipped and a column of glyphs slides through it
  const kind = o.scramble === 'reels' ? 'reels' : 'roll';
  const strip = stripAt(c, s.kind === 'scramble' ? s.p : 1, s.kind === 'scramble' ? s.dir : 'in', kind, o.glyphs);
  // the column is one slot (1.1 x the size) a glyph; the window is taller and fades at its top and bottom, so a glyph
  // passing through is seen going in and out, never cut mid-height; the landed glyph sits in the clear middle
  const H = size * 1.1;
  const win = 1.6 * H;
  const pad = size * 0.12;
  const fade = 'linear-gradient(to bottom, transparent 0, #000 22%, #000 78%, transparent 100%)';
  return (
    <div
      style={{ position: 'absolute', left: c.x - pad, top: c.y + size * 0.5 - win / 2, width: c.w + 2 * pad, height: win, overflow: 'hidden', opacity: strip.alpha, WebkitMaskImage: fade, maskImage: fade }}
    >
      {strip.items.map((it, i) => (
        <div key={i} style={{ ...base, left: 0, top: (win - H) / 2 + it.y * H, width: c.w + 2 * pad, height: H, lineHeight: `${H}px`, color: it.real ? word : scramble }}>
          {it.ch}
        </div>
      ))}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, o.tracking, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = liveAt(p, t);
  if (!live.length) return null;
  const word = colours?.word ?? '#ffffff';
  const scramble = scrambleColourOf(o, colours);
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(unit => (
        <React.Fragment key={unit.id}>
          {unit.letters.map((c, i) => (
            <LetterView key={i} c={c} unit={unit} t={t} o={o} family={font.family} word={word} scramble={scramble} />
          ))}
        </React.Fragment>
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
