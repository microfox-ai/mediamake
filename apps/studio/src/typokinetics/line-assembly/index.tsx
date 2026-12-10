// line-assembly: words built from straight bars and arcs that shoot in from the region's edges and snap together into
// letters, hold, then fly back out (or are cut, or travel over to become the next words). Everything about what is where
// and when is in plan.ts; this file draws the plan at the frame, as SVG strokes inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { bandsOf, barsAt, edgeOf, guidesAt, pensAt, piecesAt, plan, polyOf, tipAt, trusted, type Geo, type Piece, type Pt } from './plan';

/** The style's own colours for the strokes in flight, when the video gives none. */
const OWN = { a: '#ff4433', b: '#ffa21f', word: '#ffffff' };
const FONT_WEIGHT = 600;

const same = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const n = (v: number) => Math.round(v * 100) / 100;

/** The SVG path of a stroke, `part` of it drawn from its start (or from its end, `back`). */
const pathOf = (geo: Geo | null, poly: Pt[] | null, part: number, back: boolean): string => {
  if (poly) return `M ${poly.map(([x, y]) => `${n(x)} ${n(y)}`).join(' L ')}`;
  if (!geo || part <= 0) return '';
  if (geo.kind === 'line') {
    const [x1, y1, x2, y2] = back ? [geo.x2, geo.y2, geo.x1, geo.y1] : [geo.x1, geo.y1, geo.x2, geo.y2];
    // a zero-length stroke is a dot: give it a hair of length so its square or round end is drawn
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ex = len < 0.5 ? x1 + 0.5 : x1 + (x2 - x1) * part;
    const ey = len < 0.5 ? y1 : y1 + (y2 - y1) * part;
    return `M ${n(x1)} ${n(y1)} L ${n(ex)} ${n(ey)}`;
  }
  const sweep = (geo.a1 - geo.a0) * part;
  if (sweep >= 359.9) {
    // a whole circle: two half arcs
    const pts = polyOf({ ...geo, a1: geo.a0 + 360 }, 3);
    return `M ${n(pts[0][0])} ${n(pts[0][1])} A ${n(geo.r)} ${n(geo.r)} 0 0 1 ${n(pts[1][0])} ${n(pts[1][1])} A ${n(geo.r)} ${n(geo.r)} 0 0 1 ${n(pts[2][0])} ${n(pts[2][1])}`;
  }
  const from = back ? geo.a1 : geo.a0;
  const to = back ? geo.a1 - sweep : geo.a0 + sweep;
  const at = (deg: number) => [geo.cx + geo.r * Math.cos((deg * Math.PI) / 180), geo.cy + geo.r * Math.sin((deg * Math.PI) / 180)];
  const [x0, y0] = at(from);
  const [x1, y1] = at(to);
  return `M ${n(x0)} ${n(y0)} A ${n(geo.r)} ${n(geo.r)} 0 ${Math.abs(sweep) > 180 ? 1 : 0} ${back ? 0 : 1} ${n(x1)} ${n(y1)}`;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the fallback font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.fallback, { weight: String(FONT_WEIGHT) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, FONT_WEIGHT) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const word = o.colour.word || colours?.word || OWN.word;
  // the flight colours: the option, else the video's accent and hero colours (never the words' own white), else the style's
  const a = o.colour.a || (colours?.accent && !same(colours.accent, word) ? colours.accent : OWN.a);
  const b = o.colour.b || (colours?.hero && !same(colours.hero, word) && !same(colours.hero, a) ? colours.hero : OWN.b);
  const paints = [a, b, word];
  const colourOf = (paint: 0 | 1 | 2, settled: number) =>
    settled >= 1 || paint === 2 ? word : settled <= 0 ? paints[paint] : `color-mix(in srgb, ${word} ${Math.round(settled * 100)}%, ${paints[paint]})`;
  const pieces = piecesAt(p, t);
  const units = new Map(p.units.map(u => [u.id, u]));
  const guides = guidesAt(p, t);
  const pens = pensAt(p, pieces);
  const bars = barsAt(p, t);
  const tip = tipAt(p, t);
  const fontWords = p.units.flatMap(u => u.fonts.map(f => ({ f, bands: bandsOf(f, t) }))).filter(x => x.bands && x.bands.some(bd => bd.shown > 0));
  if (!pieces.length && !guides.length && !bars.length && !tip && !fontWords.length) return null;
  // square ends, except on a slanting bar: its square corners would poke out past the apex of A, M, N, V, W, 1, 2, 4, 7
  const capOf = (pc: Piece): 'round' | 'square' => {
    if (o.font === 'round' || !pc.geo || pc.geo.kind !== 'line') return o.font === 'round' ? 'round' : 'square';
    const dx = Math.abs(pc.geo.x2 - pc.geo.x1);
    const dy = Math.abs(pc.geo.y2 - pc.geo.y1);
    return Math.min(dx, dy) > 0.15 * Math.max(dx, dy) ? 'round' : 'square';
  };
  const join = o.font === 'round' ? 'round' : 'miter';
  const thin = (pc: Piece) => units.get(pc.unit)!.width;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {fontWords.map(({ f, bands }) =>
        bands!.map((bd, m) => {
          if (bd.shown <= 0) return null;
          // each third of the word is shown from its near side as its bar passes. The box is measured in the fallback
          // font, but a script it lacks is drawn by the system's font, which may run wider or taller: the clip keeps a
          // margin past the word's near side, above the top band and below the bottom one, and past its far side once
          // the bar has passed, so no letter is cut
          const far = bd.shown >= 1 ? '-40%' : `${(1 - bd.shown) * 100}%`;
          const top = m === 0 ? '-60%' : `${(m / 3) * 100}%`;
          const bottom = m === 2 ? '-60%' : `${((2 - m) / 3) * 100}%`;
          const inset = f.fromLeft ? `${top} ${far} ${bottom} -40%` : `${top} -40% ${bottom} ${far}`;
          return (
            <div
              key={`${f.text}-${f.box.x}-${m}`}
              style={{
                position: 'absolute',
                left: f.box.x,
                top: f.box.y,
                width: f.box.w,
                height: f.box.h,
                // a script the font lacks falls back to the system's font, never to boxes
                fontFamily: `"${font.family}", system-ui, sans-serif`,
                fontWeight: FONT_WEIGHT,
                fontSize: f.size,
                lineHeight: `${f.box.h}px`,
                whiteSpace: 'pre',
                color: word,
                clipPath: `inset(${inset})`,
              }}
            >
              {f.text}
            </div>
          );
        }),
      )}
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {guides.map((g, i) => (
          <line key={`g${i}`} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke={b} strokeOpacity={g.alpha} strokeWidth={Math.max(1, region.height * 0.0015)} />
        ))}
        {bars.map((r, i) => (
          <rect key={`b${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={paints[r.paint]} />
        ))}
        {pieces.map((pc, i) => {
          const d = pathOf(pc.geo, pc.poly, pc.part, pc.back);
          return d ? (
            <path
              key={`p${i}`}
              d={d}
              fill="none"
              stroke={colourOf(pc.paint, pc.settled)}
              strokeOpacity={pc.fade}
              strokeWidth={thin(pc)}
              strokeLinecap={capOf(pc)}
              strokeLinejoin={join}
            />
          ) : null;
        })}
        {pens.map(([x, y], i) => (
          <circle key={`d${i}`} cx={x} cy={y} r={Math.max(2, region.height * 0.006)} fill={b} />
        ))}
        {tip && (
          <path
            d={`M ${n(tip.r)} 0 L ${n(-tip.r * 0.7)} ${n(-tip.r * 0.75)} L ${n(-tip.r * 0.35)} 0 L ${n(-tip.r * 0.7)} ${n(tip.r * 0.75)} Z`}
            transform={`translate(${n(tip.x)} ${n(tip.y)}) rotate(${n(tip.turn)})`}
            fill={a}
          />
        )}
      </svg>
    </RegionClip>
  );
};

// White strokes suit a dark picture; on a light one set colour.word to a dark colour. The style asks nothing of the
// picture.
export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
