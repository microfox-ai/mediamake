// bar-wipe: a line at a time, wiped on and off by a bar (vertical slats, a slanted bar, an opening frame, or a thin
// bar the rows slide out of). The text is clipped to where the bar has passed and the bar is drawn only while it moves.
// Everything about what is where and when is in plan.ts and wipe.ts; this file draws that for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, liveAt, plan, resolve, type Row, type Unit } from './plan';

const pathOf = (d: string) => `path("${d}")`;

const RowText: React.FC<{ row: Row; unit: Unit; o: Options; family: string; word: string; bar: string; dy?: number }> = ({ row, unit, o, family, word, bar, dy }) => (
  <div
    style={{
      position: 'absolute',
      left: unit.block.x + row.x,
      top: unit.block.y + row.y,
      width: row.w + 2,
      height: unit.size,
      // a script the font lacks falls back to the system's font, never to boxes
      fontFamily: `"${family}", sans-serif`,
      fontWeight: o.weight,
      fontSize: unit.size,
      letterSpacing: `${o.tracking}em`,
      lineHeight: 1,
      whiteSpace: 'pre',
      color: word,
      textShadow: '0 0.03em 0.14em rgba(0,0,0,0.45)',
      transform: dy ? `translateY(${dy.toFixed(2)}px)` : undefined,
    }}
  >
    {row.parts.map((part, i) => (
      <span key={i} style={part.hero ? { color: bar } : undefined}>
        {part.text}
        {i < row.parts.length - 1 ? ' ' : ''}
      </span>
    ))}
  </div>
);

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, o.tracking, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = liveAt(p, t);
  if (!live.length) return null;
  const word = colours?.word ?? '#ffffff';
  // a bar that shows against white words when the video gives no accent: the look's own gold
  const bar = o.bar || colours?.accent || (colours?.hero && colours.hero.toLowerCase() !== word.toLowerCase() ? colours.hero : '#ffc400');
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ unit, wipe }) => (
        <React.Fragment key={unit.id}>
          {wipe.shown &&
            (wipe.rows ? (
              unit.rows.map((row, i) =>
                wipe.rows![i].hidden ? null : (
                  <div key={i} style={{ position: 'absolute', inset: 0, clipPath: pathOf(wipe.rows![i].clip) }}>
                    <RowText row={row} unit={unit} o={o} family={font.family} word={word} bar={bar} dy={wipe.rows![i].dy} />
                  </div>
                ),
              )
            ) : (
              <div style={{ position: 'absolute', inset: 0, clipPath: wipe.clip ? pathOf(wipe.clip) : undefined }}>
                {unit.rows.map((row, i) => (
                  <RowText key={i} row={row} unit={unit} o={o} family={font.family} word={word} bar={bar} />
                ))}
              </div>
            ))}
          {wipe.bar && (
            <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
              <path d={wipe.bar} fill={bar} fillRule="evenodd" stroke="rgba(0,0,0,0.3)" strokeWidth={1.5} />
            </svg>
          )}
        </React.Fragment>
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
