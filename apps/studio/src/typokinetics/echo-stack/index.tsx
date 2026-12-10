// echo-stack: one word a screen, solid and centred, with outlined or dimmed copies of itself stacked above and below
// (or one giant faint outline behind it). The copies drift while the word holds. Everything about what is where and
// when is in plan.ts; this file draws the plan at the frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { echoAt, edgeOf, fillAt, ghostAt, plan, poseAt, resolve, unitsAt, type Row, type StylePlan, type Unit } from './plan';

/** The key word's colour when the video gives no hero colour. */
const FALLBACK_HERO = '#ffd23f';

/** A text safe in an element id. */
const idOf = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_');

type Look = { family: string; o: Options; word: string; hero: string };

/** Draws the letters' outline only (the shape grown by `width` px with the letters cut out), so overlapping inner contours of a heavy font do not show. */
const RingFilter: React.FC<{ id: string; width: number }> = ({ id, width }) => (
  <svg width={0} height={0} style={{ position: 'absolute' }}>
    <filter id={id} x="0" y="0" width="100%" height="100%">
      <feMorphology in="SourceGraphic" operator="dilate" radius={Math.max(0.6, width)} result="grown" />
      {/* the letters whole (whatever their opacity), so only the ring is left */}
      <feComponentTransfer in="SourceAlpha" result="letters">
        <feFuncA type="linear" slope="60" intercept="0" />
      </feComponentTransfer>
      <feComposite in="grown" in2="letters" operator="out" />
    </filter>
  </svg>
);

/** A blur along the line only, for the slam and the smear. */
const SideBlur: React.FC<{ id: string; x: number }> = ({ id, x }) => (
  <svg width={0} height={0} style={{ position: 'absolute' }}>
    <filter id={id} x="-20%" y="-5%" width="140%" height="110%">
      <feGaussianBlur stdDeviation={`${x.toFixed(2)} 0`} />
    </filter>
  </svg>
);

/** The rows of a block as text, each in its place, drawn `scale` times as big about the block's centre and moved by (dx, dy). */
const Rows: React.FC<{ u: Unit; look: Look; scale?: number; dx?: number; dy?: number; colour?: (r: Row) => string; shadow?: boolean }> = ({ u, look, scale = 1, dx = 0, dy = 0, colour, shadow }) => (
  <>
    {u.rows.map((row, i) => {
      const size = u.size * scale;
      const w = row.w * scale;
      const centreY = u.cy + (row.y + u.size / 2 - u.cy) * scale;
      return (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: u.cx + (row.x + row.w / 2 - u.cx) * scale - w / 2 + dx,
            top: centreY - size / 2 + dy,
            width: w + size * 0.3,
            height: size,
            // a script the font lacks falls back to the system's font, never to boxes
            fontFamily: `"${look.family}", sans-serif`,
            fontWeight: look.o.weight,
            fontSize: size,
            lineHeight: 1,
            whiteSpace: 'pre',
            color: colour ? colour(row) : look.word,
            transform: look.o.slant ? `skewX(${-look.o.slant}deg)` : undefined,
            transformOrigin: '50% 50%',
            textShadow: shadow ? '0 0.03em 0.14em rgba(0,0,0,0.5)' : undefined,
          }}
        >
          {row.text}
        </div>
      );
    })}
  </>
);

const UnitView: React.FC<{ p: StylePlan; u: Unit; t: number; look: Look; frameW: number; frameH: number }> = ({ p, u, t, look, frameW, frameH }) => {
  const { o } = p;
  const pose = poseAt(p, u, t);
  const id = idOf(u.id);
  const rows = echoAt(p, u, t);
  const ghost = ghostAt(p, u, t);
  const fill = fillAt(p, u, t);
  const outline = o.echo.style === 'outline';
  const wordColour = (r: Row) => (r.hero ? look.hero : look.word);
  const pitch = u.blockH + 0.06 * u.size;
  const blur = pose.blur > 0.4;
  const full: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: frameW, height: frameH };
  return (
    <div style={full}>
      {ghost && (
        <>
          {outline && <RingFilter id={`ring-g-${id}`} width={Math.min(6, u.size * u.ghostScale * 0.006)} />}
          <div style={{ ...full, opacity: Math.min(1, ghost.opacity * (outline ? 1.3 : 0.35)), filter: outline ? `url(#ring-g-${id})` : undefined }}>
            <Rows u={u} look={look} scale={u.ghostScale} dx={ghost.dx} />
          </div>
        </>
      )}
      {rows.length > 0 && (
        <>
          {outline && <RingFilter id={`ring-e-${id}`} width={u.size * 0.012} />}
          <div style={{ ...full, filter: outline ? `url(#ring-e-${id})` : undefined }}>
            {rows.map((r, i) => (
              <div key={i} style={{ ...full, opacity: Math.min(1, r.opacity * (outline ? 1.5 : 0.55)) }}>
                <Rows u={u} look={look} dx={r.dx} dy={(r.above ? -1 : 1) * (r.k * pitch + r.dy)} />
              </div>
            ))}
          </div>
        </>
      )}
      {blur && <SideBlur id={`blur-${id}`} x={pose.blur} />}
      <div
        style={{
          ...full,
          opacity: pose.opacity,
          transform: `translateX(${pose.dx.toFixed(2)}px) scale(${pose.sx.toFixed(4)}, ${pose.sy.toFixed(4)})`,
          transformOrigin: `${u.cx}px ${u.cy}px`,
          filter: blur ? `url(#blur-${id})` : undefined,
        }}
      >
        {fill < 1 && (
          <>
            <RingFilter id={`ring-w-${id}`} width={Math.max(1, u.size * 0.014)} />
            <div style={{ ...full, opacity: 1 - fill, filter: `url(#ring-w-${id})` }}>
              <Rows u={u} look={look} colour={wordColour} />
            </div>
          </>
        )}
        <div style={{ ...full, opacity: fill }}>
          <Rows u={u} look={look} colour={wordColour} shadow />
        </div>
      </div>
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
  const { fps, width: frameW, height: frameH } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = unitsAt(p, t);
  if (!live.length) return null;
  const look: Look = { family: font.family, o, word: colours?.word ?? '#ffffff', hero: colours?.hero ?? FALLBACK_HERO };
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(u => (
        <UnitView key={u.id} p={p} u={u} t={t} look={look} frameW={frameW} frameH={frameH} />
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
