// panel-grid: the type region becomes a grid of coloured panels of the picture; panels slide over its cells as the line
// is sung, each with a small tag of the line's words, the line's marked word big on a panel of its own. Everything about
// what is where and when is in plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { artworkImage, type Artwork } from '../artwork';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, TITLE_FONT, optionsOf, type Options } from './options';
import { drawAt, edgeOf, flatOf, liftTable, plan, spanOf, TRACK, trusted, type PanelPose, type StylePlan } from './plan';

const fill: React.CSSProperties = { position: 'absolute', inset: 0 };

/** The id of the shadow lift's filter for a lift (one per value, drawn once in the scene). */
const liftId = (lift: number) => `panel-grid-lift-${Math.round(lift * 1000)}`;

/**
 * The shadow lift: an SVG filter that maps each channel through plan.ts's tone curve (`liftOf`, as a table of its points),
 * in sRGB like the CSS filters before it. Not a picture layer: its definition only, drawn once.
 */
const LiftFilter: React.FC<{ lift: number }> = ({ lift }) => {
  const table = liftTable(lift);
  return (
    <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
      <filter id={liftId(lift)} colorInterpolationFilters="sRGB">
        <feComponentTransfer>
          <feFuncR type="table" tableValues={table} />
          <feFuncG type="table" tableValues={table} />
          <feFuncB type="table" tableValues={table} />
        </feComponentTransfer>
      </filter>
    </svg>
  );
};

/**
 * A panel's picture: the artwork (both layers), its piece of the picture's middle (`panel.crop`, from plan.ts's `cropOf`)
 * scaled onto the cell, in grey (`grayscale(1)`), its shadows opened by the lift (`liftOf`; none at lift 0), then the
 * wash: multiplied by `light − dark` and added to `dark` (`plus-lighter`). Each point is `dark + lift(grey) × (light −
 * dark)`, plan.ts's `washAt` of `liftOf`: the picture's tones inside the swatch's range. Three layers; no pixel is read.
 */
const Picture: React.FC<{ pose: PanelPose; artwork: Artwork; frame: { width: number; height: number }; lift: number }> = ({ pose, artwork, frame, lift }) => {
  const { panel } = pose;
  const crop = panel.crop;
  const k = panel.w / crop.w;
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: -crop.x * k,
          top: -crop.y * k,
          width: frame.width * k,
          height: frame.height * k,
          backgroundImage: artworkImage(artwork),
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
          filter: lift > 0 ? `grayscale(1) url(#${liftId(lift)})` : 'grayscale(1)',
        }}
      />
      <div style={{ ...fill, background: spanOf(panel.swatch), mixBlendMode: 'multiply' }} />
      <div style={{ ...fill, background: panel.swatch.dark, mixBlendMode: 'plus-lighter' }} />
    </>
  );
};

const PanelView: React.FC<{
  pose: PanelPose;
  p: StylePlan;
  artwork?: Artwork;
  frame: { width: number; height: number };
  tagFamily: string;
  tagWeight: number;
  titleFamily: string;
}> = ({ pose, p, artwork, frame, tagFamily, tagWeight, titleFamily }) => {
  const { panel, dx, dy, words } = pose;
  const sw = panel.swatch;
  const titleColour = panel.title?.key ? p.palette.key : sw.ink;
  return (
    // the cell clips the panel as it slides over it
    <div style={{ position: 'absolute', left: panel.x, top: panel.y, width: panel.w, height: panel.h, overflow: 'hidden' }}>
      <div style={{ ...fill, transform: `translate(${dx}px, ${dy}px)`, overflow: 'hidden', isolation: 'isolate', background: artwork ? '#000' : flatOf(sw) }}>
        {artwork && <Picture pose={pose} artwork={artwork} frame={frame} lift={p.o.lift} />}
        {words &&
          panel.tags.map((r, i) => (
            <div
              key={`t${i}`}
              style={{
                position: 'absolute',
                left: r.x - panel.x,
                top: r.y - panel.y,
                // a script the font lacks falls back to the system's font, never to boxes
                fontFamily: `"${tagFamily}", monospace`,
                fontWeight: tagWeight,
                fontSize: panel.tagSize,
                lineHeight: 1,
                letterSpacing: `${TRACK}em`,
                whiteSpace: 'pre',
                color: sw.ink,
              }}
            >
              {r.text}
            </div>
          ))}
        {words &&
          panel.title?.rows.map((r, i) => (
            <div
              key={`h${i}`}
              style={{
                position: 'absolute',
                left: r.x - panel.x,
                top: r.y - panel.y,
                fontFamily: `"${titleFamily}", sans-serif`,
                fontWeight: 400,
                fontSize: panel.title!.size,
                lineHeight: 1,
                whiteSpace: 'pre',
                color: titleColour,
              }}
            >
              {r.text}
            </div>
          ))}
      </div>
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest, artwork }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
  const tagWeight = 700;
  const tagFont = loadGoogleFont(o.tag.font, { weight: String(tagWeight) });
  const titleFont = loadGoogleFont(TITLE_FONT, { weight: '400' });
  const ready = useMemo(() => Promise.all([tagFont.ready, titleFont.ready]), [tagFont.ready, titleFont.ready]);
  const ok = useFontsReady(ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const coloursKey = JSON.stringify(colours ?? null);
  const p = useMemo(
    () =>
      ok
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            colours,
            frameSize: { width, height },
            measure: (text, size) => measure(text, tagFont.family, size, TRACK, false, tagWeight),
            measureTitle: (text, size) => measure(text, titleFont.family, size, 0, false, 400),
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ok, lines, region.x, region.y, region.width, region.height, o, manifest, fps, width, height, coloursKey, tagFont.family, titleFont.family],
  );
  if (!p) return null;
  const poses = drawAt(p, t);
  if (!poses.length) return null;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {artwork && p.o.lift > 0 && <LiftFilter lift={p.o.lift} />}
      {poses.map(pose => (
        <PanelView
          key={pose.panel.id + pose.run.id}
          pose={pose}
          p={p}
          artwork={artwork}
          frame={{ width, height }}
          tagFamily={tagFont.family}
          tagWeight={tagWeight}
          titleFamily={titleFont.family}
        />
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
