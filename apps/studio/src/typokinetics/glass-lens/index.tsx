// glass-lens: a block of plain type with a piece of glass sliding across it, bending the words under it. Everything
// about what is where and when is in plan.ts; this file draws the pose of the frame in one SVG: the plain words with the
// glasses' shapes cut out of them, then for each glass on screen (at most two, never touching) a second copy of the
// words (over a copy of the picture, with the picture option on) clipped to the glass's shape and drawn through one
// displacement filter that magnifies its middle and presses its rim, with a red and a blue copy pushed a little further
// and less far for the fringe; over it the glass's faint inner shade, its light and its rim.
import React, { useId, useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { artworkLayers } from '../artwork';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { lensMap, scaleOf } from './map';
import { DEFAULTS, optionsOf, type Options } from './options';
import { BLOB_AMP, edgeOf, edgeWidthOf, fringeOf, outlineOf, plan, poseAt, settle, type GlassPose } from './plan';

export const FONT = { family: 'Inter', weight: 700, letterWeight: 800 };
/** The inner shade's strongest alpha, at the rim; the light's strongest alpha. */
export const SHADE = 0.22;
export const LIGHT = 0.85;
/** The light along the glass's edge, at its strongest. */
export const EDGE_LIGHT = 0.45;

// the map is a data URI: it is decoded once per page before the first frame is drawn
let mapLoad: Promise<void> | null = null;
const mapReady = (): Promise<void> =>
  (mapLoad ??= new Promise<void>(resolve => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = lensMap();
  }));

/** A light colour gets a dark edge and a dark one a light edge, so the words hold on any picture. */
const edgeFor = (colour: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(colour.trim());
  if (!m) return '#0c0c10';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#0c0c10' : '#f4f4f0';
};

/** The glass's outline as an SVG element (for the clip, the cut-out, the shade and the rim). */
const Outline: React.FC<{ g: GlassPose; t: number; family: string } & React.SVGProps<SVGElement>> = ({ g, t, family, ...paint }) => {
  const { glass, cx, cy } = g;
  if (glass.shape === 'letter' && glass.letter)
    return (
      <text
        x={cx}
        y={cy + glass.letter.h / 2}
        textAnchor="middle"
        fontFamily={`"${family}", sans-serif`}
        fontWeight={FONT.letterWeight}
        fontSize={glass.letter.size}
        {...(paint as React.SVGProps<SVGTextElement>)}
      >
        {glass.letter.char}
      </text>
    );
  if (glass.shape === 'blob') {
    const pts = outlineOf(glass, cx, cy, t, 64);
    return <path d={`M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}Z`} {...(paint as React.SVGProps<SVGPathElement>)} />;
  }
  return <circle cx={cx} cy={cy} r={glass.r} {...(paint as React.SVGProps<SVGCircleElement>)} />;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest, artwork }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => settle(optionsOf(options)), [optionsKey]);
  // the font and the bend's map load once per page; the render waits for both before anything is measured
  const font = loadGoogleFont(FONT.family, { weight: String(FONT.weight) });
  const letterFont = loadGoogleFont(FONT.family, { weight: String(FONT.letterWeight) });
  const ready = useFontsReady(font.ready);
  const letterReady = useFontsReady(letterFont.ready);
  const mapOk = useFontsReady(mapReady());
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  // every id is this scene's own: two parts of a score can be on screen together
  const uid = `gl${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const p = useMemo(
    () => (ready && letterReady && mapOk ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, FONT.weight) }) : null),
    [ready, letterReady, mapOk, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const pose = poseAt(p, t);
  if (!pose.words.length && !pose.glass) return null;
  const ink = colours?.word ?? '#ffffff';
  const edge = edgeFor(ink);
  const family = `"${font.family}", sans-serif`;
  const words = (key: string) =>
    pose.words.map(w => (
      <text
        key={`${key}${w.key}`}
        x={w.x}
        y={w.y + w.h / 2}
        dominantBaseline="central"
        fontFamily={family}
        fontWeight={FONT.weight}
        fontSize={w.size}
        fill={ink}
        stroke={edge}
        strokeOpacity={0.85}
        strokeWidth={edgeWidthOf(w.size)}
        strokeLinejoin="round"
        paintOrder="stroke"
        opacity={w.alpha}
        style={{ whiteSpace: 'pre' }}
      >
        {w.text}
      </text>
    ));
  // each glass on screen (at most two, never touching): its filter, clip, shade, light and rim
  const glassOf = (g: GlassPose) => {
    let glassParts: React.ReactNode = null;
    let defs: React.ReactNode = null;
    const { glass, cx, cy } = g;
    const id = `${uid}-${g.pass}`;
    // the bend's field: a disc round the glass (round the letter's box for a glass letter)
    const rf = glass.shape === 'letter' && glass.letter ? Math.max(glass.letter.w, glass.letter.h) / 2 : glass.shape === 'blob' ? glass.r * (1 + BLOB_AMP) : glass.r;
    const s = scaleOf(rf, p.f0);
    const fr = fringeOf(o, rf);
    const room = rf + fr + 0.2 * s + 4;
    const area = { x: cx - room, y: cy - room, width: 2 * room, height: 2 * room };
    const pushed = (scale: number, result: string) => (
      <feDisplacementMap in="SourceGraphic" in2="map" scale={scale.toFixed(2)} xChannelSelector="R" yChannelSelector="G" result={result} />
    );
    const tint = (from: string, rgb: [number, number, number], result: string) => (
      <feColorMatrix in={from} type="matrix" values={`0 0 0 0 ${rgb[0]}  0 0 0 0 ${rgb[1]}  0 0 0 0 ${rgb[2]}  0 0 0 0.95 0`} result={result} />
    );
    defs = (
      <>
        <filter id={`${id}f`} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" {...area} colorInterpolationFilters="sRGB">
          <feImage href={lensMap()} x={cx - rf} y={cy - rf} width={2 * rf} height={2 * rf} preserveAspectRatio="none" result="map" />
          {pushed(s, 'main')}
          {fr > 0 && (
            <>
              {pushed(s * 1.1, 'r0')}
              <feOffset in="r0" dx={fr} dy={-fr * 0.4} result="r1" />
              {tint('r1', [1, 0.12, 0.1], 'red')}
              {pushed(s * 0.9, 'b0')}
              <feOffset in="b0" dx={-fr} dy={fr * 0.4} result="b1" />
              {tint('b1', [0.1, 0.38, 1], 'blue')}
              <feMerge>
                <feMergeNode in="red" />
                <feMergeNode in="blue" />
                <feMergeNode in="main" />
              </feMerge>
            </>
          )}
        </filter>
        <clipPath id={`${id}c`}>
          <Outline g={g} t={t} family={font.family} />
        </clipPath>
        <radialGradient id={`${id}s`} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={rf}>
          <stop offset={0.45} stopColor="#000" stopOpacity={0} />
          <stop offset={0.8} stopColor="#000" stopOpacity={SHADE * 0.6} />
          <stop offset={0.9} stopColor="#000" stopOpacity={SHADE} />
          <stop offset={0.96} stopColor="#000" stopOpacity={0} />
        </radialGradient>
        {/* the edge catches the light, as glass does where it is seen at a slant */}
        <radialGradient id={`${id}e`} gradientUnits="userSpaceOnUse" cx={cx - rf * 0.12} cy={cy - rf * 0.12} r={rf * 1.12}>
          <stop offset={0.72} stopColor="#fff" stopOpacity={0} />
          <stop offset={0.86} stopColor="#fff" stopOpacity={EDGE_LIGHT * 0.45} />
          <stop offset={1} stopColor="#fff" stopOpacity={EDGE_LIGHT} />
        </radialGradient>
        <radialGradient id={`${id}h`} cx={0.5} cy={0.5} r={0.5}>
          <stop offset={0} stopColor="#fff" stopOpacity={LIGHT} />
          <stop offset={1} stopColor="#fff" stopOpacity={0} />
        </radialGradient>
      </>
    );
    const rim = Math.max(1.2, 0.028 * rf);
    glassParts = (
      <>
        <g clipPath={`url(#${id}c)`}>
          <g filter={`url(#${id}f)`}>
            {o.picture &&
              artworkLayers(artwork).map(src => <image key={src} href={src} x={0} y={0} width={width} height={height} preserveAspectRatio="xMidYMid slice" />)}
            {words('g')}
          </g>
          {/* the light: a soft sheen at the upper left, a small bright spot and a faint reflection at the lower right */}
          <ellipse cx={cx - rf * 0.36} cy={cy - rf * 0.44} rx={rf * 0.42} ry={rf * 0.24} transform={`rotate(-35 ${cx - rf * 0.36} ${cy - rf * 0.44})`} fill={`url(#${id}h)`} />
          <circle cx={cx - rf * 0.48} cy={cy - rf * 0.5} r={Math.max(1.5, rf * 0.06)} fill="#fff" fillOpacity={0.85} />
          <ellipse cx={cx + rf * 0.42} cy={cy + rf * 0.5} rx={rf * 0.3} ry={rf * 0.09} transform={`rotate(-35 ${cx + rf * 0.42} ${cy + rf * 0.5})`} fill={`url(#${id}h)`} opacity={0.45} />
        </g>
        <Outline g={g} t={t} family={font.family} fill={`url(#${id}s)`} />
        <Outline g={g} t={t} family={font.family} fill={`url(#${id}e)`} />
        <Outline g={g} t={t} family={font.family} fill="none" stroke="#000" strokeOpacity={0.4} strokeWidth={rim + 2.5} />
        <Outline g={g} t={t} family={font.family} fill="none" stroke="#fff" strokeOpacity={0.9} strokeWidth={rim} />
      </>
    );
      return { key: id, defs, glassParts };
  };
  const glasses = pose.glasses.map(glassOf);

  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', left: 0, top: 0 }} aria-hidden>
        {glasses.length > 0 && (
          <defs>
            {glasses.map(x => (
              <React.Fragment key={x.key}>{x.defs}</React.Fragment>
            ))}
            <mask id={`${uid}m`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
              <rect x={0} y={0} width={width} height={height} fill="#fff" />
              {pose.glasses.map(g => (
                <Outline key={g.pass} g={g} t={t} family={font.family} fill="#000" />
              ))}
            </mask>
          </defs>
        )}
        <g mask={glasses.length ? `url(#${uid}m)` : undefined}>{words('p')}</g>
        {glasses.map(x => (
          <React.Fragment key={x.key}>{x.glassParts}</React.Fragment>
        ))}
      </svg>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
