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
import type { Region, TypeColours, Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { driftAt, edgeOf, partIn, plan, stagesAt, trusted, wordPose, type Face, type Layout, type Piece, type Stage, type StylePlan } from './plan';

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

const PieceView: React.FC<{ p: Piece; l: Layout; t: number; S: number; region: Region; artwork?: { src: string }; frame: { width: number; height: number } }> = ({
  p,
  l,
  t,
  S,
  region,
  artwork,
  frame,
}) => {
  const d = driftAt(l, t, p.depth, S);
  const k = partIn(l, t);
  const slide = p.from * (1 - k) * (p.w + 0.1 * S);
  const border = Math.max(2, 0.008 * S);
  // the crop centres on the side of the picture away from the type (where a cover's subject usually is)
  const focusX = region.x + region.width / 2 > frame.width / 2 ? 0.12 + p.fx * 0.4 : 0.48 + p.fx * 0.4;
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
        background: sw.paper,
        overflow: 'hidden',
        ...clipOf(p),
      }}
    >
      <div style={{ position: 'absolute', left: border, top: border, right: border, bottom: border, overflow: 'hidden', ...clipOf(p) }}>
        {artwork ? (
          // a re-framed crop of the artwork: another part of the picture than the one behind it (a still copy: it does
          // not follow the cover's motion)
          <>
            <div
              style={{
                ...artworkFill(artwork, frame, { x: p.x + border, y: p.y + border }),
                transform: `scale(${p.zoom})`,
                transformOrigin: `${focusX * frame.width}px ${p.fy * frame.height}px`,
                // a round piece keeps the picture's colours, lifted; the others are printed on the paper like a
                // negative, the picture's light parts as dark ink, so even a dark picture gives a light piece
                filter: p.shape === 'circle' ? 'brightness(1.8) contrast(1.15) saturate(1.25)' : 'grayscale(1) invert(1) contrast(1.25)',
              }}
            />
            {p.shape !== 'circle' && <div style={{ position: 'absolute', inset: 0, background: sw.paper, mixBlendMode: 'multiply' }} />}
          </>
        ) : (
          // no artwork: a piece of halftone paper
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
  const art = o.videoColours && colours?.word ? colours.word : sw.art;
  const hot = o.videoColours && colours?.accent ? colours.accent : sw.hot;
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
  const k = partIn(l, t);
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
        <PieceView key={`p${i}`} p={piece} l={l} t={t} S={S} region={region} artwork={artwork} frame={frame} />
      ))}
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
      {l.blocks.map((b, i) => (
        <div
          key={`b${i}`}
          style={{
            position: 'absolute',
            left: b.x,
            top: b.y,
            width: b.w,
            height: b.h,
            background: sw.paper,
            transformOrigin: b.from < 0 ? 'left center' : 'right center',
            transform: `translate(${blockDrift.x}px, ${blockDrift.y}px) scaleX(${k})`,
          }}
        />
      ))}
      {l.words.map(w => {
        const pose = wordPose(l, w, t);
        if (!pose) return null;
        const colour = w.onBlock ? (w.hero && l.accent ? sw.mark : sw.ink) : w.hero && l.accent ? hot : art;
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
            measure: (text, size) => measure(text, display.family, size, 0, false, 400),
            measureFace: (face, text, size) =>
              face === 'serif' ? measure(text, serif.family, size, 0, true, 700) : face === 'caption' ? measure(text, caption.family, size, 0, false, 700) : measure(text, display.family, size, 0, false, 400),
          })
        : null,
    [ok, lines, region.x, region.y, region.width, region.height, o, manifest, fps, display.family, serif.family, caption.family],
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
