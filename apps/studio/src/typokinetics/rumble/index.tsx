// rumble: each screen is one word (or a few words, a letter, or a drawn device) that owns the region for a few
// frames, in its own lettering hand, straight on the picture: dark ink while the picture is as it is, light ink while
// the video inverts it (stateAt). Everything is drawn from font outlines (glyphs.json, loaded on first use),
// so a word can be fitted to an exact box, redrawn every frame with a new wobble ("boil"), outlined, inflated to a
// bubble, extruded, hatched, or buried under scribble. The screens and the ink stretches are worked out in build.ts.
import React, { useEffect, useMemo, useState } from 'react';
import { cancelRender, continueRender, delayRender, useVideoConfig } from 'remotion';
import { useSongTime } from '../../kit/hooks';
import type { GlyphFont } from '../../mediamake/glyphs';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { ARROWS, EDGE, FPS, RUMBLE_DEFAULTS, buildRumble, glyphOf, hash, pathBounds, rng, rumbleHits, rumbleOptions, rumblePicture, stateAt, type RumbleOptions } from './build';
import { HAND, STYLES, type Box, type Paint, type PerFrame, type Screen, type Style } from './styles';

type Outlines = Record<string, GlyphFont>;
// the outlines (about 1.9 MB) load on first use, once per page: a bundle keeps them in a chunk of their own, and the
// hosted editor, which reads them with the rest of the files, parses them only when rumble draws
let FONTS: Outlines | null = null;
let loading: Promise<Outlines> | null = null;
const loadOutlines = (): Promise<Outlines> =>
  (loading ??= import('./glyphs.json').then(m => {
    FONTS = ((m as { default?: unknown }).default ?? m) as Outlines;
    return FONTS;
  }));
/** The outlines, once loaded; the render waits for them (delayRender), and the scene draws nothing until then. */
const useOutlines = (): Outlines | null => {
  const [fonts, setFonts] = useState(FONTS);
  useEffect(() => {
    if (fonts) return;
    const handle = delayRender('rumble: font outlines');
    let live = true;
    loadOutlines().then(
      f => {
        if (live) setFonts(f);
        continueRender(handle);
      },
      e => cancelRender(e),
    );
    return () => {
      live = false;
    };
  }, [fonts]);
  return fonts;
};
/** The letters in the strobe's third state. */
const FLASH_INK = '#ffffff';

// ------------------------------------------------------------------------------------------------ geometry

type Mat = [number, number, number, number, number, number];
/** A letter placed: its outline, its matrix (outline units → px) and its outline's box. */
type Placed = { d: string; m: Mat; b: number[] };

const mul = (p: Mat, q: Mat): Mat => [
  p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1],
  p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
  p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5],
];
const T = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
const Sc = (x: number, y = x): Mat => [x, 0, 0, y, 0, 0];
const Ro = (deg: number): Mat => {
  const r = (deg * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
};
const pt = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const boundsOf = (gs: Placed[]) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of gs)
    for (const [x, y] of [[g.b[0], g.b[1]], [g.b[2], g.b[1]], [g.b[0], g.b[3]], [g.b[2], g.b[3]]]) {
      const [px, py] = pt(g.m, x, y);
      x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
    }
  return [x0, y0, x1, y1];
};
const per = <V,>(v: PerFrame<V> | undefined, k: number, fallback: V): V =>
  v === undefined ? fallback : Array.isArray(v) ? ((v as V[])[Math.min(k, (v as V[]).length - 1)] ?? fallback) : (v as V);
const isBox = (v: unknown) => Array.isArray(v) && v.length === 4 && typeof v[0] === 'number';
const boxAt = (v: PerFrame<Box> | undefined, k: number): Box | undefined =>
  v === undefined ? undefined : isBox(v) ? (v as Box) : (v as Box[])[Math.min(k, (v as Box[]).length - 1)];
const mstr = (m: Mat) => `matrix(${m.map(v => +v.toFixed(4)).join(' ')})`;
const n1 = (v: number) => +v.toFixed(1);

/** Lays the lines out by hand: every letter gets its own tilt, jump and size; lines stack tight. In a 1000-unit em. */
const layout = (text: string, st: Style, sc: Screen, seed: number, boilSeed: number): Placed[] => {
  const R = rng(seed), RB = rng(boilSeed);
  const hand = st.hand ?? HAND;
  const tumble = sc.tumble ? 2.2 : 1;
  const boil = st.boil ?? 0.3;
  const j = (amp: number) => (R() * 2 - 1) * amp * tumble + (RB() * 2 - 1) * amp * boil * tumble;
  // only called once the scene has its outlines
  const font = FONTS![st.font];
  const icons = FONTS!.icons;
  const em = (f?: GlyphFont) => (f ? 1000 / f.unitsPerEm : 1);
  const lines = text.split('/').map(line => {
    const gs: Placed[] = [];
    let x = 0;
    for (const ch of line) {
      if (ch === ' ') { x += 420; continue; }
      const g = glyphOf(font, ch, icons);
      if (!g) continue;
      // the arrows are drawn in a 1000-unit em already; an icon is in the icon font's em
      const k = ARROWS[ch] ? 1 : icons?.glyphs[ch] === g ? em(icons) : em(font);
      const b = pathBounds(g.d);
      const s = 1 + j(hand.scale);
      const cx = ((b[0] + b[2]) / 2) * k, cy = ((b[1] + b[3]) / 2) * k;
      const m = mul(T(x + cx, cy + j(hand.dy) * 1000), mul(Ro(j(hand.rot)), mul(Sc(s), mul(T(-cx, -cy), Sc(k)))));
      gs.push({ d: g.d, m, b });
      x += g.w * k * s * (st.track ?? 1);
    }
    return gs;
  }).filter(l => l.length);
  if (!lines.length) return [];
  const bs = lines.map(boundsOf);
  const maxW = Math.max(...bs.map(b => b[2] - b[0]));
  let y = 0;
  const out: Placed[] = [];
  lines.forEach((gs, i) => {
    const b = bs[i];
    const w = b[2] - b[0], h = b[3] - b[1];
    const k = st.justify && gs.length > 1 ? Math.min(1.6, maxW / w) : 1;
    const stag = sc.stagger ? (R() * 2 - 1) * maxW * 0.16 : (R() * 2 - 1) * maxW * 0.03;
    // the line's ink box → centred on x = 0, its top at y
    const m = mul(T(stag - (w * k) / 2, y), mul(Sc(k), T(-b[0], -b[1])));
    for (const g of gs) out.push({ d: g.d, m: mul(m, g.m), b: g.b });
    y += h * k + (st.gap ?? 60);
  });
  const rot = sc.rot ?? 0;
  return rot ? out.map(g => ({ ...g, m: mul(Ro(rot), g.m) })) : out;
};

/** Fits laid-out glyphs to a pixel box (centre + size). The squeeze is limited, so a font never turns to mush. */
const fit = (gs: Placed[], cx: number, cy: number, w: number, h: number): Placed[] => {
  if (!gs.length) return gs;
  const b = boundsOf(gs);
  const bw = Math.max(1, b[2] - b[0]), bh = Math.max(1, b[3] - b[1]);
  let sx = w / bw, sy = h / bh;
  // letters keep within 0.8–1.25 of their own shape
  if (sx / sy > 1.25) sx = sy * 1.25;
  if (sx / sy < 0.8) sy = sx / 0.8;
  const m = mul(T(cx, cy), mul(Sc(sx, sy), T(-(b[0] + b[2]) / 2, -(b[1] + b[3]) / 2)));
  return gs.map(g => ({ ...g, m: mul(m, g.m) }));
};

// ---- drawn lines ------------------------------------------------------------------------------------

/** Scribble hatching: many strokes leaning one way. */
const hatch = (R: () => number, cx: number, cy: number, rx: number, ry: number, count: number, len: number, angle = -62, spread = 24, edge = 0) => {
  let d = '';
  for (let i = 0; i < count; i++) {
    let px = R() * 2 - 1, py = R() * 2 - 1;
    if (edge && R() < edge) { // push towards the rim
      const k = 0.75 + R() * 0.3, a = R() * Math.PI * 2;
      px = Math.cos(a) * k; py = Math.sin(a) * k;
    }
    const a = ((angle + (R() * 2 - 1) * spread) * Math.PI) / 180;
    const l = len * (0.45 + R() * 0.75) * 0.5;
    const x = cx + px * rx, y = cy + py * ry;
    d += `M${n1(x - Math.cos(a) * l)} ${n1(y - Math.sin(a) * l)}L${n1(x + Math.cos(a) * l)} ${n1(y + Math.sin(a) * l)}`;
  }
  return d;
};
/** A circle drawn by hand, a few times round. */
const loop = (R: () => number, cx: number, cy: number, rx: number, ry: number, turns = 2.2, wob = 0.07) => {
  const steps = Math.ceil(turns * 26);
  const a0 = R() * 6.28;
  let d = '', drift = 1;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (i / 26) * Math.PI * 2;
    drift += (R() * 2 - 1) * wob * 0.35;
    drift = Math.max(1 - wob * 1.5, Math.min(1 + wob * 1.5, drift));
    const x = cx + Math.cos(a) * rx * drift, y = cy + Math.sin(a) * ry * drift;
    d += `${i ? 'L' : 'M'}${n1(x)} ${n1(y)}`;
  }
  return d;
};
const rays = (R: () => number, cx: number, cy: number, r0x: number, r0y: number, r1x: number, r1y: number, count: number) => {
  let d = '';
  for (let i = 0; i < count; i++) {
    const a = ((i + R() * 0.6) / count) * Math.PI * 2;
    const k0 = 1 + R() * 0.15, k1 = 0.75 + R() * 0.25;
    d += `M${n1(cx + Math.cos(a) * r0x * k0)} ${n1(cy + Math.sin(a) * r0y * k0)}L${n1(cx + Math.cos(a) * r1x * k1)} ${n1(cy + Math.sin(a) * r1y * k1)}`;
  }
  return d;
};
/** A crack: branches walking out from a point. Each segment remembers how far out it is, so it can grow. */
type Seg = { d: string; far: number; w: number };
const crackTree = (seed: number, reach: number): Seg[] => {
  const R = rng(seed);
  const segs: Seg[] = [];
  const branch = (x: number, y: number, a: number, far: number, depth: number, life: number) => {
    const step = reach * 35;
    const a0 = a;
    let d = `M${n1(x)} ${n1(y)}`;
    let start = far;
    for (let i = 0; i < life; i++) {
      a += (R() * 2 - 1) * 0.42 + (a0 - a) * 0.12; // wanders, but keeps heading out
      x += Math.cos(a) * step; y += Math.sin(a) * step; far += step;
      d += `L${n1(x)} ${n1(y)}`;
      if (i % 3 === 2) { segs.push({ d, far: start, w: depth === 0 ? 1 : 0.6 }); d = `M${n1(x)} ${n1(y)}`; start = far; }
      if (depth < 2 && R() < 0.09) branch(x, y, a + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.6), far, depth + 1, Math.round(life * 0.45));
    }
    segs.push({ d, far: start, w: depth === 0 ? 1 : 0.6 });
  };
  const arms = 9;
  for (let i = 0; i < arms; i++) branch(0, 0, ((i + R() * 0.7) / arms) * Math.PI * 2, 0, 0, 46 + Math.round(R() * 10));
  return segs;
};
const crackCache = new Map<string, Seg[]>();

// ------------------------------------------------------------------------------------------------ the scene

const Scene: React.FC<TypokineticProps<RumbleOptions>> = ({ lines, region, colours, options, manifest }) => {
  const { width: W, height: H } = useVideoConfig();
  const outlines = useOutlines();
  const optionsKey = JSON.stringify(options);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => rumbleOptions(options), [optionsKey]);
  const r = useMemo(() => buildRumble(lines, manifest, region, o), [lines, manifest, region.x, region.y, region.width, region.height, o]);
  const t = useSongTime();
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const frame = Math.round(t * FPS);
  const at = (s: number) => Math.round(s * FPS);
  const side = o.draws === 'side icons';
  const sc = (side ? r.sideIcons : r.screens).find(s => frame >= at(s.from) && frame < at(s.to));
  const state = stateAt(r, t);
  if (!sc || !outlines) return null;

  const AX = region.x, AY = region.y, AW = region.width, AH = region.height;
  const edge = EDGE * Math.min(AW, AH);
  // the inner box: the region less its edge margin, where every box lies
  const IX = AX + edge, IY = AY + edge, IW = AW - 2 * edge, IH = AH - 2 * edge;
  // strokes and wobble scale with the inner box's width, given for a 1080-wide column
  const u = IW / 1080;
  // no ground of its own: the letters sit on the picture; `ground` fills inside outlined, bubble and 3D letters
  const ground = state === 0 ? o.paper : o.invertedPaper;
  const ink =
    state === 0 ? o.ink
    : side ? o.invertedInk
    : state === 2 ? FLASH_INK
    : sc.accent && colours?.accent ? colours.accent
    : o.invertedInk;

  const k = frame - at(sc.from);
  const sid = sc.id ?? `${sc.text ?? sc.doodle}@${sc.from}`;
  const seed = sc.seed ?? hash(sid);
  const boilSeed = (hash(`${sid}#${k}`) % 100000) + 1;
  const RB = rng(boilSeed);

  const st: Style = { ...(STYLES[sc.style ?? 'brushCaps'] as Style) };
  if (sc.font) st.font = sc.font;
  if (sc.weight !== undefined) st.weight = sc.weight;
  if (sc.weightBy) st.weight = sc.weightBy[Math.min(k, sc.weightBy.length - 1)];
  if (sc.dry !== undefined) st.dry = sc.dry;
  if (sc.passes !== undefined) st.passes = sc.passes;
  if (sc.inflate !== undefined) st.inflate = sc.inflate;
  if (sc.depth !== undefined) st.depth = sc.depth;
  let paint: Paint = st.paint;
  const pencilled = sc.stage ? sc.stage[Math.min(k, sc.stage.length - 1)] === 'o' : false;
  if (pencilled) { paint = 'outline'; st.weight = 3.5; st.passes = 2; }
  else if (sc.fillHatch) paint = 'hatch';

  const F = (name: string) => `${uid}${name}`;
  const rough = (st.rough ?? 5) * u;
  const dry = st.dry ?? 0;
  const thr = 0.22 + 0.14 * dry;
  const fullRect = { x: 0, y: 0, width: W, height: H, filterUnits: 'userSpaceOnUse' as const };
  const turb = (seedN: number, scale: number, freq = 0.03) => (
    <>
      <feTurbulence type="fractalNoise" baseFrequency={freq / u} numOctaves={2} seed={seedN} result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale={scale} xChannelSelector="R" yChannelSelector="G" />
    </>
  );
  const defs = (
    <defs>
      <filter id={F('r1')} {...fullRect}>{turb(boilSeed, rough)}</filter>
      <filter id={F('r2')} {...fullRect}>{turb(boilSeed + 11, rough * 1.5)}</filter>
      <filter id={F('r3')} {...fullRect}>{turb(boilSeed + 23, rough * 2)}</filter>
      <filter id={F('line')} {...fullRect}>{turb(boilSeed + 5, 4 * u, 0.02)}</filter>
      <filter id={F('dry')} {...fullRect}>
        <feTurbulence type="fractalNoise" baseFrequency={`${0.07 / u} ${0.003 / u}`} numOctaves={2} seed={boilSeed + 3} result="s" />
        <feColorMatrix in="s" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  16 0 0 0 ${-16 * thr}`} result="m" />
        <feComposite in="SourceGraphic" in2="m" operator="in" result="c" />
        <feTurbulence type="fractalNoise" baseFrequency={0.03 / u} numOctaves={2} seed={boilSeed} result="n" />
        <feDisplacementMap in="c" in2="n" scale={rough} xChannelSelector="R" yChannelSelector="G" />
      </filter>
      <filter id={F('soft')} {...fullRect}>
        <feGaussianBlur in="SourceGraphic" stdDeviation={`${5 * u} ${11 * u}`} result="b" />
        <feTurbulence type="fractalNoise" baseFrequency={`${0.08 / u} ${0.01 / u}`} numOctaves={2} seed={boilSeed} result="n" />
        <feDisplacementMap in="b" in2="n" scale={22 * u} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </defs>
  );

  const box = boxAt(sc.box, k) ?? [0.5, 0.5, 0.7, 0.4];
  const bcx = AX + box[0] * AW, bcy = AY + box[1] * AH, bw = box[2] * AW, bh = box[3] * AH;
  const els: React.ReactNode[] = [];
  const line = (d: string, w: number, key: string, color = ink, filter = 'line') => (
    <path key={key} d={d} fill="none" stroke={color} strokeWidth={w * u} strokeLinecap="round" strokeLinejoin="round" filter={`url(#${F(filter)})`} />
  );

  // ---- hatching behind the word --------------------------------------------------------------------
  const halo = per(sc.halo, k, 0);
  const haloFull = halo >= 0.99;
  if (haloFull) els.push(line(hatch(RB, IX + IW / 2, IY + IH / 2, IW * 0.5, IH * 0.5, 1500, IH * 0.22, -62, 20), 9, 'halo'));

  // ---- the word --------------------------------------------------------------------------------------
  if (sc.text) {
    const gs = fit(layout(sc.text, st, sc, seed, boilSeed), bcx, bcy, bw, bh);
    if (halo > 0 && !haloFull) {
      // a fringe of short strokes hugging every letter; it thickens and spreads as the halo grows
      let d = '';
      const reach = (30 + 260 * halo) * u, len = (70 + 170 * halo) * u;
      for (const g of gs) {
        const [x0, y0] = pt(g.m, g.b[0], g.b[1]), [x1, y1] = pt(g.m, g.b[2], g.b[3]);
        const gx = (x0 + x1) / 2, gy = (y0 + y1) / 2;
        d += hatch(RB, gx, gy, Math.abs(x1 - x0) / 2 + reach * 0.5, Math.abs(y1 - y0) / 2 + reach * 0.5, Math.round(14 + 150 * halo), len, -62, 24, 0.6);
      }
      els.push(line(d, 4 + 5 * halo, 'halo'));
    }
    const paths = (key: string, props: React.SVGProps<SVGPathElement>, list = gs) =>
      list.map((g, i) => <path key={`${key}${i}`} d={g.d} transform={mstr(g.m)} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" {...props} />);
    // strokes are given for a word that fills most of the region; a smaller word gets thinner ones
    const zf = Math.min(1.4, Math.max(0.18, Math.max(bw / IW, bh / IH) / 0.7));
    const wt = Math.max((st.weight ?? 0) * u * zf, paint === 'outline' || paint === 'scribble' ? 2 * u : 0);
    const word: React.ReactNode[] = [];
    if (paint === 'fill') {
      word.push(<g key="f" filter={`url(#${F(dry > 0 ? 'dry' : 'r1')})`}>{paths('p', { fill: ink, stroke: ink, strokeWidth: wt })}</g>);
    } else if (paint === 'soft') {
      word.push(<g key="f" filter={`url(#${F('soft')})`}>{paths('p', { fill: ink, stroke: ink, strokeWidth: wt })}</g>);
    } else if (paint === 'outline' || paint === 'scribble') {
      const passes = st.passes ?? 1;
      for (let p = 0; p < passes; p++) {
        const off = p === 0 ? 0 : (paint === 'scribble' ? 20 : 4) * u * zf;
        word.push(
          <g key={`o${p}`} filter={`url(#${F(`r${(p % 3) + 1}`)})`} transform={`translate(${n1((RB() * 2 - 1) * off)} ${n1((RB() * 2 - 1) * off)})`}>
            {paths('p', { fill: p === 0 ? ground : 'none', stroke: ink, strokeWidth: wt })}
          </g>,
        );
      }
      // under a full hatch the letters are eaten thinner
      if (halo >= 0.99 && sc.knock === 2) word.push(<g key="eat" filter={`url(#${F('r3')})`}>{paths('e', { fill: 'none', stroke: ink, strokeWidth: 20 * u })}</g>);
    } else if (paint === 'bubble' || paint === 'bubbleSolid') {
      const inf = (st.inflate ?? 10) * u * 2 * zf;
      const grow = per(sc.grow, k, 1);
      if (paint === 'bubbleSolid')
        word.push(<g key="h" filter={`url(#${F('r2')})`} transform={`translate(${n1(-wt * 0.18 * grow)} ${n1(wt * 0.18 * grow)})`}>{paths('h', { fill: ink, stroke: ink, strokeWidth: inf + wt * 2 * grow })}</g>);
      const rim = paint === 'bubbleSolid' ? 3 * u : wt;
      word.push(
        <g key="b" filter={`url(#${F('r1')})`}>
          {gs.map((g, i) => (
            <React.Fragment key={i}>
              {paths(`a${i}`, { fill: ink, stroke: ink, strokeWidth: inf + rim * 2 }, [g])}
              {paths(`b${i}`, { fill: ground, stroke: ground, strokeWidth: inf }, [g])}
              {sc.shade || paint === 'bubbleSolid'
                ? paths(`c${i}`, { fill: 'none', stroke: ink, strokeWidth: 2.5 * u, strokeDasharray: `${n1(30 * u + RB() * 60 * u)} ${n1(50 * u + RB() * 90 * u)}`, opacity: 0.8 }, [{ ...g, m: mul(T(inf * 0.12, inf * 0.1), g.m) }])
                : null}
            </React.Fragment>
          ))}
        </g>,
      );
    } else if (paint === 'block3d') {
      const depth = st.depth ?? 8;
      const dx = -4.5 * u, dy = 4.5 * u;
      const side: React.ReactNode[] = [];
      for (let i = depth; i >= 1; i--)
        side.push(<g key={`s${i}`} transform={`translate(${n1(dx * i)} ${n1(dy * i)})`}>{paths('p', { fill: ground, stroke: ink, strokeWidth: (i === depth ? 3.5 : 2) * u })}</g>);
      word.push(<g key="3d" filter={`url(#${F('r1')})`}>{side}{paths('t', { fill: ground, stroke: ink, strokeWidth: 4.5 * u })}</g>);
      word.push(<g key="3e" filter={`url(#${F('r2')})`}>{paths('t', { fill: 'none', stroke: ink, strokeWidth: 2 * u })}</g>);
    } else if (paint === 'hatch') {
      const cid = F('clip');
      word.push(
        <g key="hf" filter={`url(#${F('r1')})`}>
          <clipPath id={cid}>{gs.map((g, i) => <path key={i} d={g.d} transform={mstr(g.m)} />)}</clipPath>
          {paths('p', { fill: ink, stroke: ink, strokeWidth: wt })}
          <g clipPath={`url(#${cid})`}>
            <path d={hatch(RB, bcx, bcy, bw * 0.55, bh * 0.55, Math.round(40 + (bw * bh) / (4200 * u * u)), bh * 0.16, -68, 30)} fill="none" stroke={ground} strokeWidth={2.6 * u} strokeLinecap="round" />
          </g>
        </g>,
      );
    } else if (paint === 'lines') {
      const step = (st.weight ?? 3) * u;
      word.push(
        <g key="l" filter={`url(#${F('line')})`}>
          {paths('a', { fill: ink, stroke: ink, strokeWidth: step * 9 })}
          {paths('b', { fill: ground, stroke: ground, strokeWidth: step * 7 })}
          {paths('c', { fill: ink, stroke: ink, strokeWidth: step * 5 })}
          {paths('d', { fill: ground, stroke: ground, strokeWidth: step * 3 })}
          {paths('e', { fill: ink, stroke: ink, strokeWidth: step })}
        </g>,
      );
    } else if (paint === 'giant') {
      // the field: the ground, flecked, inside a drawn frame; then the letter painted over itself a few times
      els.push(line(hatch(RB, IX + IW / 2, IY + IH / 2, IW * 0.5, IH * 0.5, 700, 26 * u, -70, 60), 3, 'fleck'));
      els.push(<rect key="frame" x={IX + 18 * u} y={IY + 18 * u} width={IW - 36 * u} height={IH - 36 * u} fill="none" stroke={ink} strokeWidth={5 * u} opacity={0.5} filter={`url(#${F('r3')})`} />);
      for (let p = 0; p < 3; p++)
        word.push(
          <g key={`g${p}`} filter={`url(#${F(`r${p + 1}`)})`} transform={`translate(${n1((RB() * 2 - 1) * 16 * u)} ${n1((RB() * 2 - 1) * 22 * u)})`}>
            {paths('p', { fill: p === 0 ? ink : 'none', stroke: ink, strokeWidth: p === 0 ? wt : wt * 0.5 })}
          </g>,
        );
    }
    els.push(<g key="word" opacity={sc.grey ?? 1}>{word}</g>);

    if (sc.extras?.includes('rays') && k >= (sc.raysFrom ?? 0)) {
      const g = 1 + (k - (sc.raysFrom ?? 0)) * 0.35;
      els.push(line(rays(RB, bcx, bcy, bw * 0.62, bh * 0.75, bw * 0.62 + 40 * u * g, bh * 0.75 + 70 * u * g, 12), 4, 'rays'));
    }
    if (sc.extras?.includes('sparkle')) {
      const sx = bcx + bw * 0.42, sy = bcy - bh * 0.46, rr = 46 * u;
      let d = '';
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI + RB() * 0.2; const l = rr * (i % 3 === 0 ? 1 : 0.5); d += `M${n1(sx - Math.cos(a) * l)} ${n1(sy - Math.sin(a) * l)}L${n1(sx + Math.cos(a) * l)} ${n1(sy + Math.sin(a) * l)}`; }
      els.push(line(d, 3, 'sparkle'));
    }
  }

  // ---- drawn devices -----------------------------------------------------------------------------------
  const dd = sc.doodle;
  if (dd === 'ring') {
    const rr = Math.max(bw, bh) / 2;
    if (sc.rays) {
      const ri = rr * 0.34;
      els.push(line(loop(RB, bcx, bcy, ri, ri * 1.08, 3.2, 0.1) + loop(RB, bcx, bcy, ri * 0.8, ri * 0.9, 2, 0.1), 3, 'ring'));
      els.push(line(rays(RB, bcx, bcy, ri * 1.5, ri * 1.5, rr, rr, 13), 3, 'rays'));
    } else {
      let d = loop(RB, bcx, bcy, rr, rr, 2.4, 0.04) + loop(RB, bcx, bcy, rr * 0.94, rr * 0.96, 1.6, 0.05);
      if (rr > 150 * u) d += loop(RB, bcx, bcy, rr * 0.42, rr * 0.45, 2.4, 0.07);
      if (rr > 60 * u) d += loop(RB, bcx, bcy, rr * 0.1, rr * 0.12, 2, 0.12);
      els.push(line(d, rr > 300 * u ? 4 : 3, 'ring'));
    }
  } else if (dd === 'blob') {
    els.push(line(loop(RB, bcx, bcy, bw / 2, bh / 2, 3, 0.1) + loop(RB, bcx, bcy, bw * 0.3, bh * 0.34, 3, 0.2), 4, 'blob'));
  } else if (dd === 'holes') {
    const count = per(sc.n, k, 1), cr = per(sc.cracks, k, 0);
    const prev = k > 0 ? per(sc.n, k - 1, 0) : 0;
    const RS = rng(seed);
    (sc.pts ?? []).slice(0, count).forEach(([px, py], i) => {
      const fresh = i >= prev ? 0.55 : 1;
      const x = AX + px * AW, y = AY + py * AH, rh = 78 * u * fresh * (0.85 + RS() * 0.3);
      els.push(line(loop(RB, x, y, rh, rh * 1.1, 3.4, 0.09) + rays(RB, x, y, rh * 0.95, rh * 1.05, rh * 1.7, rh * 1.8, 22), 3.5, `h${i}`));
      if (cr > 0) {
        const key = `h${seed}:${i}`;
        if (!crackCache.has(key)) crackCache.set(key, crackTree(seed + i * 97, 1));
        const reach = IW * 0.3;
        const dM = crackCache.get(key)!.filter(s => s.far <= cr * 900 && s.w === 1).map(s => s.d).join('');
        const dS = crackCache.get(key)!.filter(s => s.far <= cr * 900 && s.w !== 1).map(s => s.d).join('');
        els.push(<g key={`c${i}`} transform={`translate(${n1(x)} ${n1(y)}) scale(${(reach / 1000).toFixed(4)})`}>
          <path d={dM} fill="none" stroke={ink} strokeWidth={5 * u} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
          <path d={dS} fill="none" stroke={ink} strokeWidth={2.5 * u} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
        </g>);
        els.push(<circle key={`k${i}`} cx={x} cy={y} r={rh * 0.82} fill={ground} />);
        els.push(line(loop(RB, x, y, rh, rh * 1.1, 3.4, 0.09), 3.5, `hh${i}`));
      }
    });
  } else if (dd === 'crack') {
    const amount = per(sc.amount, k, 1);
    const key = `c${seed}`;
    if (!crackCache.has(key)) crackCache.set(key, crackTree(seed, 1));
    const segs = crackCache.get(key)!.filter(s => s.far <= amount * 1000);
    const reach = IW * 0.52 * (sc.scale ?? 1);
    const c = sc.at ?? [0.5, 0.5];
    const x = AX + c[0] * AW, y = AY + c[1] * AH;
    els.push(
      <g key="crack" filter={`url(#${F('line')})`}>
        <g transform={`translate(${n1(x)} ${n1(y)}) scale(${(reach / 1000).toFixed(4)})`}>
          <path d={segs.filter(s => s.w === 1).map(s => s.d).join('')} fill="none" stroke={ink} strokeWidth={(5 + 3 * Math.min(1, amount)) * u} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
          <path d={segs.filter(s => s.w !== 1).map(s => s.d).join('')} fill="none" stroke={ink} strokeWidth={2.5 * u} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <path d={hatch(RB, x, y, 14 * u, 14 * u, 16, 60 * u * (0.4 + amount), 0, 180)} fill="none" stroke={ink} strokeWidth={3 * u} strokeLinecap="round" />
      </g>,
    );
  } else if (dd === 'scribble') {
    if (sc.mode === 'field') {
      els.push(line(hatch(RB, bcx, bcy, bw / 2, bh / 2, 800, bh * 0.3, -70, 22), 5, 'sf'));
    } else {
      const rx = bw / 2, ry = bh / 2;
      const nPts = Math.round(40 + 260 * Math.min(1, Math.max(box[2], box[3])));
      let d = '';
      let px = bcx, py = bcy;
      for (let i = 0; i < nPts; i++) {
        const far = i % 2 === 0;
        const a = RB() * Math.PI * 2, rr = far ? 0.6 + RB() * 0.45 : RB() * 0.3;
        const x = bcx + Math.cos(a) * rx * rr, y = bcy + Math.sin(a) * ry * rr;
        d += i === 0 ? `M${n1(x)} ${n1(y)}` : `Q${n1(px + (RB() * 2 - 1) * rx * 0.3)} ${n1(py + (RB() * 2 - 1) * ry * 0.3)} ${n1(x)} ${n1(y)}`;
        px = x; py = y;
      }
      els.push(line(d, Math.max(box[2], box[3]) > 0.2 ? 5 : 3, 'sb'));
    }
  } else if (dd === 'field') {
    const amount = per(sc.amount, k, 1);
    els.push(line(hatch(RB, IX + IW / 2, IY + IH / 2, IW / 2, IH / 2, Math.round(1400 * amount), IH * 0.24, -64, 26), 5 + 5 * amount, 'field'));
  } else if (dd === 'specks') {
    const amount = per(sc.amount, k, 0.5);
    [[0.3, 0.22], [0.7, 0.24], [0.32, 0.5], [0.72, 0.52], [0.3, 0.78], [0.7, 0.76]].forEach(([px, py], i) => {
      const x = IX + (0.5 + (px - 0.5) * Math.min(1, amount * 1.6)) * IW, y = IY + (0.42 + (py - 0.42) * Math.min(1, amount * 1.6)) * IH;
      els.push(line(hatch(RB, x, y, 8 * u, 8 * u, 9, 150 * u * amount, 0, 180), 3, `sp${i}`));
    });
  }

  // the ink stays inside the region, fading out across its edge margin (where no box reaches) instead of being cut
  return (
    <RegionClip region={region} edge={edge}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', left: 0, top: 0 }}>
        {defs}
        {els}
      </svg>
    </RegionClip>
  );
};

export default { Scene, defaults: RUMBLE_DEFAULTS, hits: rumbleHits, picture: rumblePicture } satisfies Typokinetic<RumbleOptions>;
