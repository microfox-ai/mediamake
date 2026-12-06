// liquid-warp: a line (or a few short lines) at a time as one centred block, warped by a liquid ripple. Everything
// about what is where and when, and how strongly the block is warped at each moment, is in plan.ts; this file draws
// the pose of the current frame through an SVG filter on the block's own box: a noise field (fixed per block, its
// seed never changes) that travels slowly, pushing the letters by the pose's warp, then for the blobs a blur and a
// hard cut of the blurred edge, so neighbouring letters pool together and come apart again.
import React, { useId, useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { blurOf, edgeOf, liveAt, plan, pushOf, slideOf, trusted, type Block, type Pose, type Row } from './plan';

/** How far the noise field travels back and forth, as a part of the size. */
const TRAVEL = 0.45;
/** The mirror image's own ripple, like water: always on, as a part of the size. */
const WATER = 0.1;
/** How far the noise is spread from its middle (values past 0 and 1 are clipped, so the push stays in its bound). */
const CONTRAST = 2.2;
/** How strongly the mirror image shows. */
const MIRROR_ALPHA = 0.42;

type FieldProps = {
  id: string;
  /** The element's size in px, to set the filter's region with room for the travel and the push. */
  w: number;
  h: number;
  size: number;
  seed: number;
  /** The noise's grain along x and y, px. */
  fx: number;
  fy: number;
  /** Where the noise has travelled to, px. */
  dx: number;
  dy: number;
  /** The push (the displacement's scale), px. */
  push: number;
  /** The blur that pools the letters, px (none under a third of a px). */
  blur: number;
  /** Push along x only. */
  sideways?: boolean;
};

/** One liquid filter: a noise field, moved; the letters pushed by it; then pooled into blobs when there is blur. */
const Field: React.FC<FieldProps> = ({ id, w, h, size, seed, fx, fy, dx, dy, push, blur, sideways }) => {
  // room round the element for the noise's travel and the push, so nothing is cut by the filter's own box
  const room = TRAVEL * size + push / 2 + 2;
  const mx = room / Math.max(1, w);
  const my = room / Math.max(1, h);
  return (
    <filter
      id={id}
      x={`${(-mx * 100).toFixed(2)}%`}
      y={`${(-my * 100).toFixed(2)}%`}
      width={`${(100 + 200 * mx).toFixed(2)}%`}
      height={`${(100 + 200 * my).toFixed(2)}%`}
      colorInterpolationFilters="sRGB"
    >
      <feTurbulence type="fractalNoise" baseFrequency={`${fx.toFixed(5)} ${fy.toFixed(5)}`} numOctaves={2} seed={seed} result="noise" />
      <feOffset in="noise" dx={dx.toFixed(2)} dy={dy.toFixed(2)} result="drift" />
      {/* the noise sits mostly near its middle: spread it out, so the push reaches its bound (scale / 2) more often */}
      <feComponentTransfer in="drift" result="moved">
        <feFuncR type="linear" slope={CONTRAST} intercept={(0.5 - CONTRAST / 2).toFixed(3)} />
        <feFuncG type="linear" slope={CONTRAST} intercept={(0.5 - CONTRAST / 2).toFixed(3)} />
      </feComponentTransfer>
      {sideways && <feColorMatrix in="moved" type="matrix" values="1 0 0 0 0  0 0 0 0 0.5  0 0 1 0 0  0 0 0 0 1" result="flat" />}
      <feDisplacementMap
        in="SourceGraphic"
        in2={sideways ? 'flat' : 'moved'}
        scale={push.toFixed(2)}
        xChannelSelector="R"
        yChannelSelector="G"
        result="pushed"
      />
      {blur > 0.33 && (
        <>
          <feGaussianBlur in="pushed" stdDeviation={blur.toFixed(2)} result="soft" />
          <feComponentTransfer in="soft">
            <feFuncA type="linear" slope="10" intercept="-4.6" />
          </feComponentTransfer>
        </>
      )}
    </filter>
  );
};

type DrawProps = { block: Block; pose: Pose; o: Options; t: number; family: string; colour: string; uid: string };

/** The rows of a block (or of its mirror image), placed inside the element that starts at `origin`. */
const Rows: React.FC<{ rows: Row[]; block: Block; pose: Pose; origin: { x: number; y: number }; family: string; weight: number; colour: string; flip?: boolean }> = ({
  rows,
  block,
  pose,
  origin,
  family,
  weight,
  colour,
  flip,
}) => (
  <>
    {rows.map((r, i) => (
      <div
        key={i}
        style={{
          position: 'absolute',
          left: r.x - origin.x + slideOf(block, r, pose),
          top: r.y - origin.y,
          width: r.w,
          height: r.h,
          // a script the font lacks falls back to the system's font, never to boxes
          fontFamily: `"${family}", serif`,
          fontWeight: weight,
          fontSize: block.size,
          lineHeight: 1,
          whiteSpace: 'pre',
          color: colour,
          transform: flip ? 'scaleY(-1)' : undefined,
        }}
      >
        {r.text}
      </div>
    ))}
  </>
);

const Liquid: React.FC<DrawProps> = ({ block, pose, o, t, family, colour, uid }) => {
  const { size, box, pad } = block;
  const freq = 1 / Math.max(1, o.ripple.scale * size);
  const smear = o.look === 'smear';
  const fx = smear ? freq * 0.12 : freq;
  const fy = smear ? freq * 1.6 : freq;
  // the field travels back and forth at about `ripple.flow` sizes a second, its own way for each block
  const amp = TRAVEL * size;
  const period = o.ripple.flow > 0 ? (2 * Math.PI * TRAVEL) / o.ripple.flow : Infinity;
  const phase = (block.seed % 628) / 100;
  const angle = Number.isFinite(period) ? (2 * Math.PI * t) / period + phase : phase;
  const dx = amp * Math.sin(angle);
  const dy = 0.35 * amp * Math.cos(angle * 0.7 + phase);
  const push = pushOf(block, o, pose);
  const blur = blurOf(block, pose);
  const key = `lw${uid}-${block.index}`;
  // the main rows' own box (the mirror image has its own)
  const main = block.rows;
  const mainBox = {
    x: box.x,
    y: box.y,
    w: box.w,
    h: Math.max(...main.map(r => r.y + r.h)) + pad - box.y,
  };
  const field = { size, seed: block.seed, fx, fy, dx, dy, sideways: smear };
  const fringe = o.look === 'fringe';
  const layers: { id: string; colour: string; scale: number; shift: number }[] = fringe
    ? [
        { id: `${key}o`, colour: o.edge.outer, scale: 1.3, shift: 0.02 },
        { id: `${key}i`, colour: o.edge.inner, scale: 1.15, shift: 0.01 },
        { id: `${key}m`, colour, scale: 1, shift: 0 },
      ]
    : [{ id: `${key}m`, colour, scale: 1, shift: 0 }];
  const mirror = block.mirror;
  const mirrorBox = mirror.length
    ? { x: box.x, y: Math.min(...mirror.map(r => r.y)) - pad, w: box.w, h: Math.max(...mirror.map(r => r.y + r.h)) - Math.min(...mirror.map(r => r.y)) + 2 * pad }
    : null;
  return (
    <>
      <svg width={0} height={0} style={{ position: 'absolute' }}>
        <defs>
          {layers.map(l => (
            // the fringe's layers push further than the letters, so their colours show at the moving edges
            <Field key={l.id} id={l.id} w={mainBox.w} h={mainBox.h} push={(push * l.scale) / (fringe ? 1.3 : 1)} blur={blur} {...field} />
          ))}
          {mirrorBox && (
            <Field
              id={`${key}w`}
              w={mirrorBox.w}
              h={mirrorBox.h}
              {...field}
              seed={block.seed + 7}
              fx={freq * 0.2}
              fy={freq * 2.4}
              push={Math.min(push + WATER * size, pushOf(block, o, { ...pose, warp: 1 }))}
              blur={blur}
              sideways
            />
          )}
        </defs>
      </svg>
      {layers.map(l => (
        <div
          key={l.id}
          style={{
            position: 'absolute',
            left: mainBox.x + l.shift * size,
            top: mainBox.y + l.shift * size,
            width: mainBox.w,
            height: mainBox.h,
            filter: `url(#${l.id})`,
            opacity: pose.opacity,
          }}
        >
          <Rows rows={main} block={block} pose={pose} origin={mainBox} family={family} weight={o.weight} colour={l.colour} />
        </div>
      ))}
      {mirrorBox && (
        <div
          style={{
            position: 'absolute',
            left: mirrorBox.x,
            top: mirrorBox.y,
            width: mirrorBox.w,
            height: mirrorBox.h,
            filter: `url(#${key}w)`,
            opacity: pose.opacity * MIRROR_ALPHA,
            WebkitMaskImage: 'linear-gradient(to bottom, #000 0%, rgba(0,0,0,0.15) 100%)',
            maskImage: 'linear-gradient(to bottom, #000 0%, rgba(0,0,0,0.15) 100%)',
          }}
        >
          <Rows rows={mirror} block={block} pose={pose} origin={mirrorBox} family={family} weight={o.weight} colour={colour} flip />
        </div>
      )}
    </>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(options), [optionsKey]);
  // every filter's id is this scene's own: two parts of a score can be on screen together
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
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
  const live = liveAt(p, t);
  if (!live) return null;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <Liquid block={live.block} pose={live.pose} o={p.o} t={t} family={font.family} colour={colours?.word ?? '#ffffff'} uid={uid} />
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
