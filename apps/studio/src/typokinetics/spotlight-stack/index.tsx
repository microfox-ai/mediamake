// spotlight-stack: a line's words (or one word repeated) stacked in rows; the sung row is singled out and the spotlight
// passes down the stack word by word. Everything about what is where and when is in plan.ts; this file draws the plan
// at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, LINE_HEIGHT, plan, settle, stacksAt, type RowPose, type Settled } from './plan';

/** A pattern over solid letters, made from gradients and clipped to the glyphs. */
const texture = (kind: Settled['texture'], colour: string): React.CSSProperties => {
  if (kind === 'none') return { color: colour };
  const layers =
    kind === 'grain'
      ? [
          'radial-gradient(rgba(0,0,0,0.55) 0.7px, transparent 1.3px) 0 0 / 4px 4px',
          'radial-gradient(rgba(255,255,255,0.35) 0.6px, transparent 1.2px) 2px 1px / 6px 5px',
          `linear-gradient(${colour}, ${colour})`,
        ]
      : ['repeating-linear-gradient(0deg, rgba(0,0,0,0.55) 0 1.5px, transparent 1.5px 4px)', `linear-gradient(${colour}, ${colour})`];
  return { color: 'transparent', WebkitTextFillColor: 'transparent', backgroundImage: layers.join(', '), WebkitBackgroundClip: 'text', backgroundClip: 'text' };
};

const Row: React.FC<{ row: RowPose; o: Settled; family: string; word: string; hero: string; stack: number }> = ({ row, o, family, word, hero, stack }) => {
  const colour = row.hero && o.hero ? hero : word;
  // room above and below the letters, so a pattern clipped to them is not cut at the box
  const pad = o.texture === 'none' ? 0 : row.size * 0.2;
  const base: React.CSSProperties = {
    position: 'absolute',
    left: row.x - pad,
    top: row.y - pad,
    width: row.w + 2 * pad,
    height: row.size * LINE_HEIGHT + 2 * pad,
    padding: pad,
    boxSizing: 'border-box',
    // a script the font lacks falls back to the system's font, never to boxes
    fontFamily: `"${family}", "Arial Black", sans-serif`,
    fontWeight: o.weight,
    fontSize: row.size,
    lineHeight: `${row.size * LINE_HEIGHT}px`,
    whiteSpace: 'pre',
    transformOrigin: `${pad}px ${pad}px`,
    transform: row.sy !== 1 ? `scaleY(${row.sy.toFixed(4)})` : undefined,
    opacity: row.opacity * stack,
    filter: row.blur > 0.15 ? `blur(${row.blur.toFixed(2)}px)` : undefined,
  };
  if (o.spotlight === 'fill' && !row.caption) {
    // the quiet rows are outlines; the sung one fills solid over its own outline
    const line = Math.max(1.2, row.size * 0.022);
    return (
      <>
        <div style={{ ...base, color: 'transparent', WebkitTextStroke: `${line.toFixed(2)}px ${colour}` }}>{row.text}</div>
        {row.fill > 0.01 ? <div style={{ ...base, ...texture(o.texture, colour), opacity: row.opacity * stack * row.fill }}>{row.text}</div> : null}
      </>
    );
  }
  return <div style={{ ...base, ...texture(o.texture, colour) }}>{row.text}</div>;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => settle(optionsOf(options)), [optionsKey]);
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
  const drawn = stacksAt(p, t);
  if (!drawn.length) return null;
  const word = colours?.word ?? '#ffffff';
  const hero = colours?.hero ?? o.heroColour;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {drawn.map(d => d.rows.map(row => <Row key={row.key} row={row} o={o} family={font.family} word={word} hero={hero} stack={d.opacity} />))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
