// panel-grid: the type region splits into coloured panels of the picture that slide in and tile, each with a small tag
// of the line's words; the line's marked word lands big on a dark band. Everything about what is where and when is in
// plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { artworkFill, type Artwork } from '../artwork';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, TITLE_FONT, optionsOf, type Options } from './options';
import { drawAt, edgeOf, flatOf, plan, TRACK, trusted, type PanelPose, type StylePlan } from './plan';

/**
 * The wash, inside the panel only (it is isolated): the picture in grey (a grey layer blended by saturation keeps only
 * the picture's lightness; with the negative wash it is turned over, white minus it), multiplied by the light colour (its lights become that colour, its darks black), then
 * lightened by the dark colour (its darks become that colour). So every point of the panel lies between the swatch's
 * dark and light colours, and its ink keeps its contrast on all of it. Fixed CSS blends: no pixel is read.
 */
const Wash: React.FC<{ dark: string; light: string; negative: boolean }> = ({ dark, light, negative }) => (
  <>
    <div style={{ position: 'absolute', inset: 0, background: '#808080', mixBlendMode: 'saturation' }} />
    {/* negative: the grey turned over (white minus it), so the picture's darks take the light colour */}
    {negative && <div style={{ position: 'absolute', inset: 0, background: '#ffffff', mixBlendMode: 'difference' }} />}
    <div style={{ position: 'absolute', inset: 0, background: light, mixBlendMode: 'multiply' }} />
    <div style={{ position: 'absolute', inset: 0, background: dark, mixBlendMode: 'lighten' }} />
  </>
);

/**
 * The picture's levels before the wash: lifted and stretched (a dark cover's shadows spread across the whole wash, its
 * lights clip to white) so the panel shows the picture's shapes and not one flat colour. It stays a grey from black to
 * white, so the wash still keeps every point between the swatch's two colours.
 */
const LEVELS = 'grayscale(1) brightness(2.4) contrast(1.35)';

const PanelView: React.FC<{
  pose: PanelPose;
  p: StylePlan;
  artwork?: Artwork;
  frame: { width: number; height: number };
  tagFamily: string;
  tagWeight: number;
  titleFamily: string;
}> = ({ pose, p, artwork, frame, tagFamily, tagWeight, titleFamily }) => {
  const { panel, block, dx, dy, open, opacity, title } = pose;
  const sw = panel.swatch;
  const titleColour = panel.title?.key ? p.palette.key : sw.ink;
  return (
    <div
      style={{
        position: 'absolute',
        left: panel.x,
        top: panel.y,
        width: panel.w,
        height: panel.h,
        transform: `translate(${dx}px, ${dy}px)`,
        overflow: 'hidden',
        isolation: 'isolate',
        background: artwork ? '#000' : flatOf(sw, p.o.wash),
        clipPath: open < 1 ? `inset(0 ${((1 - open) * 100).toFixed(3)}% 0 0)` : undefined,
      }}
    >
      {artwork && (
        <>
          {/* the picture in place: lying exactly over the same piece of it behind the panel once the panel rests */}
          <div style={{ ...artworkFill(artwork, frame, { x: panel.x, y: panel.y }), filter: LEVELS }} />
          <Wash dark={sw.dark} light={sw.light} negative={p.o.wash === 'negative'} />
        </>
      )}
      {opacity > 0 &&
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
              fontSize: block.tagSize,
              lineHeight: 1,
              letterSpacing: `${TRACK}em`,
              whiteSpace: 'pre',
              color: sw.ink,
              opacity,
            }}
          >
            {r.text}
          </div>
        ))}
      {title &&
        title.opacity > 0 &&
        panel.title!.rows.map((r, i) => {
          const rows = panel.title!.rows;
          const x0 = Math.min(...rows.map(x => x.x));
          const x1 = Math.max(...rows.map(x => x.x + x.w));
          const y0 = rows[0].y;
          const y1 = rows[rows.length - 1].y + panel.title!.size;
          return (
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
                opacity: title.opacity,
                transformOrigin: `${(x0 + x1) / 2 - r.x}px ${(y0 + y1) / 2 - r.y}px`,
                transform: title.scale !== 1 ? `scale(${title.scale})` : undefined,
              }}
            >
              {r.text}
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
            measure: (text, size) => measure(text, tagFont.family, size, TRACK, false, tagWeight),
            measureTitle: (text, size) => measure(text, titleFont.family, size, 0, false, 400),
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ok, lines, region.x, region.y, region.width, region.height, o, manifest, fps, coloursKey, tagFont.family, titleFont.family],
  );
  if (!p) return null;
  const poses = drawAt(p, t);
  if (!poses.length) return null;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {poses.map(pose => (
        <PanelView
          key={`${pose.block.id}|${pose.panel.id}`}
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
