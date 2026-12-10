// word-shape: the sung block stands still in the waist of a silhouette made of small dim repeats of it, row by row;
// the rows slide, the shape breathes and sways about the waist, and at line breaks it cuts to the next shape. Everything
// about what is where and when is in plan.ts; this file draws `drawAt` for the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { drawAt, edgeOf, plan, SEP, trusted, type RowDrawn } from './plan';

/** The hero colour when the video gives none: never the words' white. */
const HERO = '#ffd23f';
/** A soft shadow of the block's letters only (never a box), so they hold on the picture's pale flashes. */
const SHADOW = '0 0 0.14em rgba(0, 0, 0, 0.55), 0 0.03em 0.08em rgba(0, 0, 0, 0.5)';

/** A row of repeats: one text node, cut to its span with soft ends. */
const Row: React.FC<{ row: RowDrawn; text: string; family: string; weight: number }> = ({ row, text, family, weight }) => {
  const pad = row.size * 0.15;
  const fade = Math.min(row.size * 0.6, (row.x1 - row.x0) / 3);
  const mask = `linear-gradient(to right, transparent 0, #000 ${fade}px, #000 calc(100% - ${fade}px), transparent 100%)`;
  return (
    <div
      style={{
        position: 'absolute',
        left: row.x0,
        top: row.y - pad,
        width: row.x1 - row.x0,
        height: row.size + 2 * pad,
        overflow: 'hidden',
        WebkitMaskImage: mask,
        maskImage: mask,
        opacity: row.alpha,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: row.start - row.x0,
          top: pad,
          fontFamily: family,
          fontWeight: weight,
          fontStyle: row.italic ? 'italic' : 'normal',
          fontSize: row.size,
          lineHeight: 1,
          whiteSpace: 'pre',
        }}
      >
        {(text + SEP).repeat(row.count)}
      </div>
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind, an unknown choice or one out of range gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the fonts load once per page; the render waits for them before anything is measured
  const upright = loadGoogleFont(o.font, { weight: String(o.weight) });
  const slanted = o.rows.slant ? loadGoogleFont(o.font, { weight: String(o.weight), style: 'italic' }) : null;
  const both = useMemo(() => Promise.all([upright.ready, slanted?.ready]).then(() => undefined), [upright, slanted]);
  const ready = useFontsReady(both);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan(
            { lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, upright.family, size, 0, false, o.weight) },
            (text, size) => measure(text, upright.family, size, 0, true, o.weight),
          )
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, upright.family],
  );
  if (!p) return null;
  const d = drawAt(p, t);
  if (!d) return null;
  // a script the font lacks falls back to the system's font, never to boxes
  const family = `"${upright.family}", "Helvetica Neue", Arial, sans-serif`;
  const ink = colours?.word ?? '#ffffff';
  const hero = colours?.hero && colours.hero !== ink ? colours.hero : HERO;
  const clipId = `word-shape-glyph-${Math.round(region.x)}-${Math.round(region.y)}`;
  const rows = d.rows.map(row => <Row key={row.slot} row={row} text={d.piece.text} family={family} weight={o.weight} />);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <div style={{ position: 'absolute', left: 0, top: 0, width, height, color: ink }}>
        {d.glyph ? (
          <>
            {/* the giant letter the rows are cut to: a clip only, nothing of it is drawn */}
            <svg width={0} height={0} style={{ position: 'absolute' }}>
              <defs>
                <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
                  <text x={d.glyph.x} y={d.glyph.baseline} fontSize={d.glyph.size} fontFamily={family} fontWeight={o.weight} textAnchor="middle">
                    {d.glyph.letter}
                  </text>
                </clipPath>
              </defs>
            </svg>
            <div style={{ position: 'absolute', left: 0, top: 0, width, height, clipPath: `url(#${clipId})`, WebkitClipPath: `url(#${clipId})` }}>{rows}</div>
          </>
        ) : (
          rows
        )}
        {d.piece.read.map((r, i) => (
          <div
            key={`read-${i}`}
            style={{ position: 'absolute', left: r.x, top: r.y, fontFamily: family, fontWeight: o.weight, fontSize: r.size, lineHeight: 1, whiteSpace: 'pre', textShadow: SHADOW }}
          >
            {r.words.map((w, k) => (
              <React.Fragment key={k}>
                {k > 0 ? ' ' : ''}
                <span style={w.hero ? { color: hero } : undefined}>{w.text}</span>
              </React.Fragment>
            ))}
          </div>
        ))}
      </div>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
