// grunge-hit: a big word at a time, hit in through a burst of ink and a dry-brush swipe (or a starburst, a stamp, a
// slam), then held as a solid worn stencil word: a rough print edge, scuffs at its tops and feet, a few scratches
// crawling over it. Everything about what is where and when is in plan.ts; this file draws `posesAt` and `graphicsAt`
// for the current frame, as one SVG inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { hash } from '../random';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, FONTS, optionsOf, type Options } from './options';
import { coloursOf, edgeOf, graphicsAt, holesAt, hitsOf, plan, posesAt, shardAt, strokeOf, trusted, unitColours, type ColourRole, type Mark, type Pt, type Unit, type UnitPose } from './plan';

/**
 * The print's rough edge: the noise has `grain` waves across a letter's height, and the displacement's scale is `push`
 * sizes at texture 1 (the edge then wanders by about a quarter of that each way; half as far at the default).
 */
const ROUGH = { grain: 9, push: 0.12 };

const path = (pts: Pt[]) => `M${pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L')}Z`;

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const weight = FONTS[o.font];
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, weight],
  );
  if (!p) return null;
  const poses = posesAt(p, t);
  if (!poses.length) return null;
  const c = coloursOf(o, colours);
  // a screen's colours, the burst's inks among them (deep enough to read every word of it against), worked out in plan.ts
  const cache = new Map<string, ReturnType<typeof unitColours>>();
  const coloursOfUnit = (u: Unit) => cache.get(u.id) ?? cache.set(u.id, unitColours(c, o, u)).get(u.id)!;
  const wordColour = (u: Unit) => coloursOfUnit(u).word;
  const roleColour = (u: Unit, role: ColourRole) => coloursOfUnit(u)[role];
  const marks = graphicsAt(p, t);
  const byUnit = new Map(poses.map(pose => [pose.unit.id, pose.unit]));
  const drawMark = (m: Mark, i: number) => {
    const u = byUnit.get(m.unit)!;
    const fill = roleColour(u, m.colour);
    if (m.kind === 'dot') return <circle key={i} cx={m.x} cy={m.y} r={m.r} fill={fill} opacity={m.opacity} />;
    if (m.kind === 'shape') return <path key={i} d={path(m.pts)} fill={fill} opacity={m.opacity} />;
    return <polyline key={i} points={m.pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ')} fill="none" stroke={fill} strokeWidth={m.width} strokeLinejoin="round" opacity={m.opacity} />;
  };
  const family = `"${font.family}", sans-serif`;

  /**
   * One screen's letters (and its print shadow and misprint copies), their edge roughened like a worn print (the same
   * on every frame: it never boils), masked by its scuffs and scratches.
   */
  const letters = (pose: UnitPose, maskId: string) => {
    const u = pose.unit;
    const own = wordColour(u);
    const copies: { dx: number; dy: number; fill: string; opacity: number }[] = [{ dx: 0.02, dy: 0.028, fill: 'rgba(0,0,0,0.42)', opacity: 1 }];
    if (pose.fringe > 0.2)
      copies.push({ dx: -pose.fringe / u.size, dy: 0, fill: roleColour(u, 'next'), opacity: 0.8 }, { dx: pose.fringe / u.size, dy: 0.3 * (pose.fringe / u.size), fill: roleColour(u, 'other'), opacity: 0.8 });
    return (
      <g mask={`url(#${maskId})`}>
        <g filter={o.texture > 0 ? `url(#${maskId.replace(/-m$/, '-r')})` : undefined}>
          {u.words.flatMap((w, k) =>
            w.pieces.flatMap((pc, j) => {
              const fill = w.key && u.keyColour && o.key === 'colour' ? c.key : own;
              const stroke = strokeOf(w.hero, pc.size);
              const text = (dx: number, dy: number, colour: string, opacity: number, key: string) => (
                <text
                  key={key}
                  x={pc.x + pc.w / 2 + dx * u.size}
                  y={pc.y + pc.size / 2 + dy * u.size}
                  fontFamily={family}
                  fontWeight={weight}
                  fontSize={pc.size}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={colour}
                  stroke={stroke ? colour : undefined}
                  strokeWidth={stroke ? 2 * stroke : undefined}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  opacity={opacity}
                >
                  {pc.text}
                </text>
              );
              return [...copies.map((cp, ci) => text(cp.dx, cp.dy, cp.fill, cp.opacity, `${k}-${j}-c${ci}`)), text(0, 0, fill, 1, `${k}-${j}`)];
            }),
          )}
        </g>
      </g>
    );
  };

  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
        <defs>
          {poses.map(pose => {
            const u = pose.unit;
            const id = `gh-${hash(u.id)}`;
            const pad = u.size;
            const b = u.block;
            return (
              <React.Fragment key={id}>
                {/* the rough edge: the letters pushed about by a still noise as coarse as a stroke of the letter, so the
                    edge is worn at the scale of the word, never a pixel fuzz */}
                {o.texture > 0 && (
                  <filter id={`${id}-r`} filterUnits="userSpaceOnUse" x={b.x - pad} y={b.y - pad} width={b.w + 2 * pad} height={b.h + 2 * pad} colorInterpolationFilters="sRGB">
                    <feTurbulence type="fractalNoise" baseFrequency={(ROUGH.grain / u.size).toFixed(4)} numOctaves={2} seed={hash(u.id) % 997} result="n" />
                    <feDisplacementMap in="SourceGraphic" in2="n" scale={(ROUGH.push * u.size * o.texture).toFixed(2)} xChannelSelector="R" yChannelSelector="G" />
                  </filter>
                )}
                <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x={b.x - pad} y={b.y - pad} width={b.w + 2 * pad} height={b.h + 2 * pad}>
                  <rect x={b.x - pad} y={b.y - pad} width={b.w + 2 * pad} height={b.h + 2 * pad} fill="#fff" />
                  {holesAt(pose).map((h, i) => (
                    <circle key={i} cx={h.x} cy={h.y} r={h.r} fill="#000" />
                  ))}
                  {u.scratches.map((s, i) => (
                    <line
                      key={`s${i}`}
                      x1={s.x1}
                      y1={s.y1}
                      x2={s.x2}
                      y2={s.y2}
                      stroke="#000"
                      strokeWidth={s.width}
                      strokeLinecap="round"
                      strokeDasharray={s.dash.map(d => d.toFixed(1)).join(' ')}
                      strokeDashoffset={(-s.speed * pose.crawl).toFixed(2)}
                    />
                  ))}
                </mask>
                {pose.phase === 'out' && u.leave === 'shatter'
                  ? u.shards.map((s, i) => (
                      <clipPath key={i} id={`${id}-k${i}`} clipPathUnits="userSpaceOnUse">
                        <path d={path(s.pts)} />
                      </clipPath>
                    ))
                  : null}
              </React.Fragment>
            );
          })}
        </defs>
        {marks.filter(m => m.behind).map(drawMark)}
        {poses.map(pose => {
          const u = pose.unit;
          const id = `gh-${hash(u.id)}`;
          if (pose.phase === 'out' && u.leave === 'shatter')
            return (
              <g key={id} opacity={pose.opacity}>
                {u.shards.map((s, i) => {
                  const at = shardAt(p, s, pose.q);
                  return (
                    <g key={i} transform={`translate(${at.dx.toFixed(2)} ${at.dy.toFixed(2)}) rotate(${((at.turn * 180) / Math.PI).toFixed(2)} ${s.cx.toFixed(1)} ${s.cy.toFixed(1)})`} clipPath={`url(#${id}-k${i})`}>
                      {letters(pose, `${id}-m`)}
                    </g>
                  );
                })}
              </g>
            );
          const b = u.block;
          const cx = b.x + b.w / 2;
          const cy = b.y + b.h / 2;
          return (
            <g
              key={id}
              opacity={pose.opacity}
              transform={`translate(${(cx + pose.dx).toFixed(2)} ${(cy + pose.dy).toFixed(2)}) scale(${pose.scale.toFixed(4)}) translate(${(-cx).toFixed(2)} ${(-cy).toFixed(2)})`}
              style={pose.blur > 0.3 ? { filter: `blur(${pose.blur.toFixed(1)}px)` } : undefined}
            >
              {letters(pose, `${id}-m`)}
            </g>
          );
        })}
        {marks.filter(m => !m.behind).map(drawMark)}
      </svg>
    </RegionClip>
  );
};

/** The screens that arrive with their burst: a moment the video may react to (a marked word the strongest). */
const hits: Typokinetic<Options>['hits'] = (lines, options, manifest) =>
  hitsOf(plan({ lines, region: { x: 0, y: 0, width: 960, height: 1080 }, options: trusted(optionsOf(options)), manifest, fps: 30, measure: (text, size) => [...text].length * size * 0.55 }));

export default { Scene, defaults: DEFAULTS, hits } satisfies Typokinetic<Options>;
