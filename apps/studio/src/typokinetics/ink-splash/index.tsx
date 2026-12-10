// ink-splash: a word or two at a time, painted on by a brush as it is sung. A mask with a ragged, bristled leading edge
// uncovers the brushed words, bristle streaks run ahead of the edge, the brush leaves a tapering stroke under them, and
// the ink it flings lands round the words as splashes, blots and specks that then hold still. A ragged stroke wipes the
// unit off where the song leaves time. Everything about what is where and when is in plan.ts; this file draws
// `swashesAt`, `spatterAt`, `headsAt` and `piecesAt` for the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { BRUSHES, DEFAULTS, optionsOf, type Options } from './options';
import { coloursOf, edgeOf, headsAt, KEYLINE, pictureOf, piecesAt, plan, spatterAt, swashesAt, trusted, type Pt } from './plan';

const f1 = (v: number) => v.toFixed(1);
const path = (pts: Pt[]) => `M${pts.map(q => `${f1(q.x)},${f1(q.y)}`).join('L')}Z`;
/** A closed outline drawn round (quadratic curves through the midpoints), so a blot reads as a lump of ink. */
const roundPath = (pts: Pt[]) => {
  const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const n = pts.length;
  const start = mid(pts[n - 1], pts[0]);
  let d = `M${f1(start.x)},${f1(start.y)}`;
  for (let k = 0; k < n; k++) {
    const m = mid(pts[k], pts[(k + 1) % n]);
    d += `Q${f1(pts[k].x)},${f1(pts[k].y)} ${f1(m.x)},${f1(m.y)}`;
  }
  return `${d}Z`;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the brush face loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(BRUSHES[o.brush], { weight: '400' });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, 400) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const pieces = piecesAt(p, t);
  const spots = spatterAt(p, t);
  const swashes = swashesAt(p, t);
  if (!pieces.length && !spots.length && !swashes.length) return null;
  const heads = headsAt(p, t);
  const c = coloursOf(o, colours);
  const sizeOf = new Map(p.units.map(u => [u.id, u.size]));
  const keyOf = new Map(p.units.flatMap(u => u.words.map((w, k) => [`${u.id}|${k}`, w.key] as const)));
  // a script the brush face lacks (Telugu, Japanese) falls back to the system's face, never to boxes
  const family = `"${font.family}", sans-serif`;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {/* the stroke beside the words, the ink round them and the brush head's bristles, in one layer under the words */}
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {swashes.map(sw => (
          <path key={`s${sw.unit}`} d={path(sw.pts)} fill={c.fill} stroke={c.edge} strokeWidth={(0.018 * (sizeOf.get(sw.unit) ?? 100)).toFixed(2)} paintOrder="stroke" strokeLinejoin="round" />
        ))}
        {spots.map((s, i) => {
          const size = sizeOf.get(s.unit) ?? 100;
          if (s.kind === 'speck') return <circle key={i} cx={f1(s.x)} cy={f1(s.y)} r={(s.r * s.scale).toFixed(2)} fill={c.fill} />;
          const outline = s.outline.map(q => ({ x: s.x + q.x * s.scale, y: s.y + q.y * s.scale }));
          return (
            <g key={i}>
              <path d={roundPath(outline)} fill={c.fill} stroke={c.edge} strokeWidth={(0.018 * size).toFixed(2)} paintOrder="stroke" />
              {s.drops.map((d, k) => (
                <circle key={k} cx={f1(s.x + (d.x - s.x) * s.scale)} cy={f1(s.y + (d.y - s.y) * s.scale)} r={(d.r * s.scale).toFixed(2)} fill={c.fill} />
              ))}
            </g>
          );
        })}
        {heads.map((h, i) => (
          // a bristle is the ink of the word it paints: the key word's in the key colour
          <path key={`h${i}`} d={path(h.pts)} fill={keyOf.get(`${h.unit}|${h.word}`) ? c.key : c.fill} opacity={0.92} />
        ))}
      </svg>
      {pieces.map(d => {
        const key = d.role === 'key';
        const line = KEYLINE * d.size;
        return (
          <div
            key={`${d.unit}-${d.word}-${d.x.toFixed(0)}-${d.y.toFixed(0)}`}
            style={{
              position: 'absolute',
              left: d.x,
              top: d.y,
              width: d.w,
              height: d.h,
              fontFamily: family,
              fontWeight: 400,
              fontSize: d.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: key ? c.key : c.fill,
              // the keyline lies under the ink (stroke painted first), so the letters hold on any picture
              WebkitTextStroke: `${(2 * line).toFixed(2)}px ${key ? c.keyEdge : c.edge}`,
              paintOrder: 'stroke fill',
              clipPath: d.clip ? `polygon(${d.clip.map(q => `${f1(q.x - d.x)}px ${f1(q.y - d.y)}px`).join(', ')})` : undefined,
            }}
          >
            {d.text}
          </div>
        );
      })}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS, picture: pictureOf } satisfies Typokinetic<Options>;
