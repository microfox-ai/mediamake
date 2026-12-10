// drip-melt: a word at a time (two or three where the singing is fast) in heavy rounded capitals of molten colour that
// drift slowly inside them, sitting in the upper part of the region; from the feet of the letters drips hang, lengthen,
// thin at the neck and let go of a round bead that runs off the bottom of the region, again and again. Everything about
// what is where and when is in plan.ts; this file draws the plan at the frame as SVG. Each screen has one filter, its glow;
// the drips are drawn under the letters (their tops inside the letters' ink), so the join is seamless and the letters stay
// sharp.
import React, { useId, useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, FACE, optionsOf, type Options } from './options';
import { beadsAt, dripsAt, edgeOf, marbleAt, paletteOf, plan, posesAt, RIM, smearAt, trusted, type Drip, type Unit } from './plan';

const f = (n: number) => n.toFixed(1);

/** A drip's outline: a soft flare inside the letter, a thin neck, a round bead at the tip (a stub has no bead). */
const dripPath = (d: Drip): string => {
  const tip = d.baseline + d.length;
  const fl = d.flare / 2;
  const n = d.neck / 2;
  const w = d.width / 2;
  if (d.stub || d.bead <= 0) {
    const neckY = Math.min(tip, d.baseline + 0.3 * d.length);
    return `M ${f(d.x - fl)} ${f(d.top)} C ${f(d.x - fl)} ${f(d.baseline)} ${f(d.x - n)} ${f(neckY - 0.2 * (neckY - d.baseline))} ${f(d.x - n)} ${f(neckY)} Q ${f(d.x)} ${f(tip + n)} ${f(d.x + n)} ${f(neckY)} C ${f(d.x + n)} ${f(neckY - 0.2 * (neckY - d.baseline))} ${f(d.x + fl)} ${f(d.baseline)} ${f(d.x + fl)} ${f(d.top)} Z`;
  }
  const r = d.bead;
  const cy = tip - r;
  const neckY = Math.max(d.baseline + 0.1 * r, Math.min(d.baseline + 0.35 * (cy - d.baseline) + 0.3 * r, cy - 0.9 * r));
  const shoulder = Math.max(neckY, cy - 0.85 * r);
  return [
    `M ${f(d.x - fl)} ${f(d.top)}`,
    // the flare curls in from the letter's foot to the neck
    `C ${f(d.x - fl)} ${f(d.baseline)} ${f(d.x - n)} ${f(d.baseline + 0.2 * (neckY - d.baseline))} ${f(d.x - n)} ${f(neckY)}`,
    // down the neck, widening to the bead
    `C ${f(d.x - n)} ${f(shoulder)} ${f(d.x - Math.max(w, r * 0.9))} ${f(cy - 0.9 * r)} ${f(d.x - r)} ${f(cy)}`,
    `A ${f(r)} ${f(r)} 0 0 0 ${f(d.x + r)} ${f(cy)}`,
    `C ${f(d.x + Math.max(w, r * 0.9))} ${f(cy - 0.9 * r)} ${f(d.x + n)} ${f(shoulder)} ${f(d.x + n)} ${f(neckY)}`,
    `C ${f(d.x + n)} ${f(d.baseline + 0.2 * (neckY - d.baseline))} ${f(d.x + fl)} ${f(d.baseline)} ${f(d.x + fl)} ${f(d.top)}`,
    'Z',
  ].join(' ');
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, options, manifest, colours }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(FACE.family, { weight: String(FACE.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  // ids unique to this instance, so two parts on one screen never share a gradient or a filter
  const uid = useId().replace(/[^a-z0-9]/gi, '');
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, FACE.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  const pal = useMemo(() => paletteOf(o.colour, colours), [o.colour, colours?.word, colours?.hero]);
  if (!p) return null;
  const poses = posesAt(p, t);
  const beads = beadsAt(p, t);
  if (!poses.length && !beads.length) return null;
  const family = `"${font.family}", sans-serif`;
  const texts = (u: Unit, which: 'all' | 'key' | 'plain', props: React.SVGProps<SVGTextElement> = {}) =>
    u.words.flatMap((w, k) =>
      which === 'all' || (which === 'key') === w.key
        ? w.pieces.map((pc, i) => (
            <text key={`${k}-${i}`} x={pc.x} y={pc.baseline} fontFamily={family} fontWeight={FACE.weight} fontSize={pc.size} style={{ whiteSpace: 'pre' }} {...props}>
              {pc.text}
            </text>
          ))
        : [],
    );
  const stops = (list: string[], id: string, m: { angle: number; shift: number }, period: number, cx: number, cy: number) => (
    <linearGradient
      id={id}
      gradientUnits="userSpaceOnUse"
      spreadMethod="repeat"
      x1={cx}
      y1={cy}
      x2={cx + period}
      y2={cy}
      gradientTransform={`rotate(${m.angle.toFixed(2)} ${cx} ${cy}) translate(${m.shift.toFixed(2)} 0)`}
    >
      {[...list, list[0]].map((c, i) => (
        <stop key={i} offset={i / list.length} stopColor={c} />
      ))}
    </linearGradient>
  );
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {/* the beads that have let go fall under everything, so they pass behind live words, never in front */}
        {beads.map((b, i) => (
          <ellipse key={`b${i}`} cx={b.x} cy={b.y} rx={b.r / Math.sqrt(b.stretch)} ry={b.r * b.stretch} fill={pal.bead} stroke={pal.rim} strokeWidth={Math.max(1, b.r * 0.18)} paintOrder="stroke" />
        ))}
        {poses.map(pose => {
          const u = pose.unit;
          const id = `dm${uid}-${u.id.replace(/[^a-z0-9]/gi, '')}`;
          const m = marbleAt(u, t);
          const cx = u.block.x + u.block.w / 2;
          const cy = u.block.y + u.block.h / 2;
          const drips = dripsAt(p, pose, t);
          const streaks = smearAt(p, pose, pal);
          const rim = 2 * RIM * u.size;
          const glow = 0.06 * u.size;
          const lift = pose.dy;
          const hasKey = u.words.some(w => w.key);
          return (
            <g key={u.id} opacity={pose.opacity}>
              <defs>
                {stops(pal.bands, `${id}-a`, m, m.period, cx, cy)}
                {stops(pal.swirl, `${id}-b`, { angle: m.angle2, shift: m.shift2 }, m.period * 0.62, cx, cy)}
                {hasKey && stops(pal.key, `${id}-k`, m, m.period, cx, cy)}
                <linearGradient id={`${id}-shade`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0.25" stopColor={pal.rim} stopOpacity={0} />
                  <stop offset="1" stopColor={pal.rim} stopOpacity={0.4} />
                </linearGradient>
                <filter id={`${id}-glow`} x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation={glow} />
                </filter>
              </defs>
              {/* the vertical smear: stretched copies of the words dragged down from their top (and a material's colour split) */}
              {streaks.length > 0 && (
                <g>
                  {streaks.map((s, i) => (
                    <g
                      key={i}
                      transform={`translate(${s.dx.toFixed(1)} ${(s.dy + lift).toFixed(1)}) translate(0 ${s.oy.toFixed(1)}) scale(1 ${s.sy.toFixed(3)}) translate(0 ${(-s.oy).toFixed(1)})`}
                      fill={s.colour}
                      opacity={s.alpha.toFixed(3)}
                    >
                      {texts(u, 'all')}
                    </g>
                  ))}
                </g>
              )}
              {/* the glow: the letters' and drips' outlines, blurred (the one filter) */}
              <g filter={`url(#${id}-glow)`} opacity={pal.glowAlpha} fill={pal.glow} stroke={pal.glow} strokeWidth={rim * 3} strokeLinejoin="round">
                <g transform={lift ? `translate(0 ${lift.toFixed(1)})` : undefined}>{texts(u, 'all')}</g>
                {drips.map((d, i) => (
                  <path key={`g${i}`} d={dripPath(d)} />
                ))}
              </g>
              <g transform={lift ? `translate(0 ${lift.toFixed(1)})` : undefined}>
                {/* the dark edge of the letters and the drips, under every fill, so no line shows where a drip leaves its letter */}
                <g stroke={pal.rim} strokeWidth={rim} strokeLinejoin="round" fill={pal.rim}>
                  {texts(u, 'all')}
                </g>
              </g>
              {drips.map((d, i) => (
                <path key={`r${i}`} d={dripPath(d)} fill={pal.rim} stroke={pal.rim} strokeWidth={rim} strokeLinejoin="round" />
              ))}
              {/* the drips' liquid, darker towards the bead */}
              {drips.map((d, i) => (
                <g key={`d${i}`}>
                  <path d={dripPath(d)} fill={`url(#${id}-${u.words[u.slots[d.slot].word]?.key ? 'k' : 'a'})`} />
                  <path d={dripPath(d)} fill={`url(#${id}-shade)`} />
                </g>
              ))}
              <g transform={lift ? `translate(0 ${lift.toFixed(1)})` : undefined}>
                {/* the letters: bands of colour drifting slowly, a second layer drifting against them (the marbling) */}
                <g fill={`url(#${id}-a)`}>{texts(u, 'plain')}</g>
                {hasKey && <g fill={`url(#${id}-k)`}>{texts(u, 'key')}</g>}
                <g fill={`url(#${id}-b)`} opacity={0.42}>
                  {texts(u, 'all')}
                </g>
                {/* the arrival's white heat, cooling to the colour */}
                {pose.heat > 0.01 && (
                  <g fill="#fffdf2" opacity={pose.heat}>
                    {texts(u, 'all')}
                  </g>
                )}
              </g>
            </g>
          );
        })}
      </svg>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
