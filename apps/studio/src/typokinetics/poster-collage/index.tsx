// poster-collage: an editorial collage laid out again for every line. Big type at several sizes and faces, small
// captions on paper blocks, cut-out pieces of the artwork, a huge cropped copy of the key word and faint columns of the
// neighbouring lines; each line gets a new arrangement by a cut, a push or a zoom through its key word, the palette
// swapping by section. Everything about what is where and when is in plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { artworkFill } from '../artwork';
import { rng } from '../random';
import { RegionClip } from '../region';
import type { TypeColours, Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { blockIn, driftAt, edgeOf, GIANT_DEPTH, giantPose, partIn, plan, stagesAt, trusted, wordPose, type Face, type Layout, type Piece, type Stage, type StylePlan } from './plan';

type Families = Record<Face, string>;

/** A torn edge along the right side of a shape, as a CSS polygon, the same for the same seed. */
const tornClip = (seed: number) => {
  const r = rng(seed);
  const pts = ['0% 0%', '96% 0%'];
  for (let i = 1; i < 12; i++) pts.push(`${(90 + r() * 10).toFixed(1)}% ${((i / 12) * 100).toFixed(1)}%`);
  pts.push('95% 100%', '0% 100%');
  return `polygon(${pts.join(', ')})`;
};
const clipOf = (p: Piece): React.CSSProperties =>
  p.shape === 'circle'
    ? { borderRadius: '50%' }
    : p.shape === 'slant'
      ? { clipPath: 'polygon(14% 0, 100% 0, 86% 100%, 0 100%)' }
      : p.shape === 'torn'
        ? { clipPath: tornClip(p.seed) }
        : {};

/** The pieces' fixed lift: a little brighter and crisper than the picture, so a piece reads as a print of it. No pixel is sampled. */
export const LIFT = 'brightness(1.25) contrast(1.08) saturate(1.05)';
/** A tinted piece: the picture in grey, lifted, so over its underlay it prints as a two-tone of the underlay and white. */
const TINT = 'grayscale(1) brightness(1.4) contrast(1.15)';
/**
 * How a print sits on its underlay: `lighten`, so the picture's shadows take the underlay's colour and its lights stay
 * the picture's. A crop of a near-black part reads as a flat scrap of coloured paper, never as a hole. The piece is
 * isolated, so the blend never reaches the picture behind it.
 */
export const PRINT_BLEND = 'lighten';

/** The contrast ratio of two #rrggbb colours (WCAG's relative luminance). */
const contrast = (a: string, b: string) => {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const PieceView: React.FC<{ p: Piece; l: Layout; t: number; S: number; artwork?: { src: string }; frame: { width: number; height: number } }> = ({ p, l, t, S, artwork, frame }) => {
  const d = driftAt(l, t, p.depth, S);
  const k = partIn(l, t);
  const slide = p.from * (1 - k) * (p.w + 0.1 * S);
  // a thin paper border round a print of the picture
  const border = Math.max(2, 0.006 * S);
  const iw = Math.max(1, p.w - 2 * border);
  const ih = Math.max(1, p.h - 2 * border);
  // the picture zoomed, its point (cx, cy) at the piece's centre, kept inside the picture's edges
  const W = frame.width * p.zoom;
  const H = frame.height * p.zoom;
  const ox = Math.max(0, Math.min(W - iw, p.cx * W - iw / 2));
  const oy = Math.max(0, Math.min(H - ih, p.cy * H - ih / 2));
  const sw = l.swatch;
  return (
    <div
      style={{
        position: 'absolute',
        left: p.x,
        top: p.y,
        width: p.w,
        height: p.h,
        transform: `translate(${d.x + slide}px, ${d.y}px) rotate(${p.turn}deg)`,
        background: sw.name === 'black' || sw.name === 'graphite' || sw.name === 'rust' ? '#f4f1ea' : sw.paper,
        overflow: 'hidden',
        isolation: 'isolate',
        ...clipOf(p),
      }}
    >
      <div style={{ position: 'absolute', left: border, top: border, width: iw, height: ih, overflow: 'hidden', isolation: 'isolate', background: p.under, ...clipOf(p) }}>
        {artwork ? (
          // a still copy of another part of the picture than the one behind it, in its own colours (it does not follow
          // the cover's motion)
          <>
            <div style={{ ...artworkFill(artwork, { width: W, height: H }, { x: ox, y: oy }), filter: p.tint ? TINT : LIFT, mixBlendMode: PRINT_BLEND }} />
          </>
        ) : (
          // no artwork: a piece of halftone paper, the same size and border
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: sw.paper,
              backgroundImage: `radial-gradient(${sw.ink} 28%, transparent 31%)`,
              backgroundSize: `${(0.022 * S).toFixed(1)}px ${(0.022 * S).toFixed(1)}px`,
              opacity: 0.9,
            }}
          />
        )}
      </div>
    </div>
  );
};

const StageView: React.FC<{
  s: Stage;
  t: number;
  p: StylePlan;
  fam: Families;
  colours?: TypeColours;
  artwork?: { src: string };
  frame: { width: number; height: number };
}> = ({ s, t, p, fam, colours, artwork, frame }) => {
  const l = s.layout;
  const { S, region, o } = p;
  const sw = l.swatch;
  // over the picture the words take the video's word colour and the key word the video's hero colour; on paper they keep
  // the palette's. The giant set's paper is the swatch's ink, under the giant key word in its paper colour.
  const art = o.videoColours && colours?.word ? colours.word : sw.art;
  const heroOnArt = o.videoColours && colours?.hero ? colours.hero : null;
  const hot = sw.hot;
  const inverse = o.layouts === 'giant';
  const paper = inverse ? sw.ink : sw.paper;
  const onPaper = inverse ? sw.paper : sw.ink;
  // the key word on the giant set's dark paper takes the first of the swatch's hot and mark colours that reads on it
  const markOnPaper = inverse ? ([sw.hot, sw.mark].find(c => contrast(c, sw.ink) >= 3) ?? sw.paper) : sw.mark;
  const faceStyle = (face: Face): React.CSSProperties => ({
    position: 'absolute',
    // a script the font lacks falls back to the system's font, never to boxes
    fontFamily: `"${fam[face]}", ${face === 'serif' ? 'serif' : face === 'caption' ? 'monospace' : 'sans-serif'}`,
    fontWeight: face === 'display' ? 400 : 700,
    fontStyle: face === 'serif' ? 'italic' : 'normal',
    lineHeight: 1,
    whiteSpace: 'pre',
  });
  const textDrift = driftAt(l, t, 0.15, S);
  const blockDrift = driftAt(l, t, 0.3, S);
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: frame.width,
        height: frame.height,
        transformOrigin: `${s.cx}px ${s.cy}px`,
        transform: `translate(${s.dx}px, ${s.dy}px) scale(${s.scale})`,
        opacity: s.alpha,
      }}
    >
      {l.pieces.map((piece, i) => (
        <PieceView key={`p${i}`} p={piece} l={l} t={t} S={S} artwork={artwork} frame={frame} />
      ))}
      {l.giant &&
        (() => {
          const pose = giantPose(l, t);
          if (!pose) return null;
          const gd = driftAt(l, t, GIANT_DEPTH, S);
          return (
            <div
              style={{
                ...faceStyle('display'),
                left: l.giant.x + gd.x,
                top: l.giant.y + gd.y,
                fontSize: l.giant.size,
                color: sw.paper,
                opacity: pose.alpha,
                transformOrigin: 'center center',
                transform: `scale(${pose.scale})`,
              }}
            >
              {l.giant.text}
            </div>
          );
        })()}
      {l.echo && (
        <div
          style={{
            ...faceStyle(l.echo.face),
            left: l.echo.x + driftAt(l, t, 1.4, S).x,
            top: l.echo.y + driftAt(l, t, 1.4, S).y,
            fontSize: l.echo.size,
            // a giant capital echo in the paper's colour, a serif one fainter in the words' colour
            color: l.echo.face === 'serif' ? art : sw.paper,
            opacity: l.echo.face === 'serif' ? 0.2 : 0.3,
          }}
        >
          {l.echo.text}
        </div>
      )}
      {l.columns.map((c, i) => {
        const offset = (((t - l.from) * c.speed) % c.period + c.period) % c.period;
        const copies = Math.ceil(region.height / Math.max(1, c.period)) + 2;
        return (
          <div key={`c${i}`} style={{ position: 'absolute', left: c.x, top: region.y, width: c.w, height: region.height, overflow: 'hidden', opacity: 0.3 }}>
            <div style={{ position: 'absolute', left: 0, top: -offset }}>
              {Array.from({ length: copies }, (_, n) =>
                c.words.map((w, m) => (
                  <div key={`${n}-${m}`} style={{ ...faceStyle('caption'), position: 'relative', fontSize: c.size, height: c.size * 1.25, color: art }}>
                    {w}
                  </div>
                )),
              )}
            </div>
          </div>
        );
      })}
      {l.blocks.map((b, i) => {
        const k = blockIn(l, b, t);
        if (k <= 0) return null;
        return (
        <div
          key={`b${i}`}
          style={{
            position: 'absolute',
            left: b.x,
            top: b.y,
            width: b.w,
            height: b.h,
            background: paper,
            transformOrigin: b.from < 0 ? 'left center' : 'right center',
            transform: `translate(${blockDrift.x}px, ${blockDrift.y}px) scaleX(${k})`,
          }}
        />
        );
      })}
      {l.words.map(w => {
        const pose = wordPose(l, w, t);
        if (!pose) return null;
        const colour = w.onBlock ? (w.hero && l.accent ? markOnPaper : onPaper) : w.hero ? (heroOnArt ?? (l.accent ? hot : art)) : art;
        return (
          <div
            key={`w${w.k}`}
            style={{
              ...faceStyle(w.face),
              left: w.x,
              top: w.y,
              width: w.w,
              fontSize: w.size,
              color: colour,
              opacity: pose.alpha,
              transformOrigin: 'center center',
              transform: `translate(${textDrift.x}px, ${textDrift.y + pose.dy}px) scale(${pose.scale})`,
              // words on the picture get a soft dark edge so they read on any artwork
              textShadow: w.onBlock ? undefined : '0 0 0.08em rgba(0,0,0,0.55), 0 0.02em 0.03em rgba(0,0,0,0.5)',
            }}
          >
            {w.text}
          </div>
        );
      })}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest, artwork }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const display = loadGoogleFont(o.fonts.display, { weight: '400' });
  const serif = loadGoogleFont(o.fonts.serif, { weight: '700', style: 'italic' });
  const caption = loadGoogleFont(o.fonts.caption, { weight: '700' });
  const ready = useMemo(() => Promise.all([display.ready, serif.ready, caption.ready]), [display.ready, serif.ready, caption.ready]);
  const ok = useFontsReady(ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const fam: Families = { display: display.family, serif: serif.family, caption: caption.family };
  const p = useMemo(
    () =>
      ok
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            frame: { width, height },
            measure: (text, size) => measure(text, display.family, size, 0, false, 400),
            measureFace: (face, text, size) =>
              face === 'serif' ? measure(text, serif.family, size, 0, true, 700) : face === 'caption' ? measure(text, caption.family, size, 0, false, 700) : measure(text, display.family, size, 0, false, 400),
          })
        : null,
    [ok, lines, region.x, region.y, region.width, region.height, o, manifest, fps, width, height, display.family, serif.family, caption.family],
  );
  if (!p) return null;
  const stages = stagesAt(p, t);
  if (!stages.length) return null;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {stages.map(s => (
        <StageView key={s.layout.id} s={s} t={t} p={p} fam={fam} colours={colours} artwork={artwork} frame={{ width, height }} />
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
