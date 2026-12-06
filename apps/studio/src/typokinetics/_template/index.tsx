// _template: a line at a time, centred in the region. It fades in as it is sung and fades out after, or as the
// next line comes. Everything about what is where and when is in plan.ts; this file draws the plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { likeDefaults } from '../options';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, plan, screensAt } from './plan';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => likeDefaults(DEFAULTS, optionsOf(options)), [optionsKey]);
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
  const live = screensAt(p, t);
  if (!live.length) return null;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ screen, opacity }) =>
        screen.rows.map((row, i) => (
          <div
            key={`${screen.id}-${i}`}
            style={{
              position: 'absolute',
              left: row.x,
              top: row.y,
              width: row.w,
              // a script the font lacks falls back to the system's font, never to boxes
              fontFamily: `"${font.family}", sans-serif`,
              fontWeight: o.weight,
              fontSize: screen.size,
              lineHeight: 1,
              whiteSpace: 'pre',
              color: colours?.word ?? '#ffffff',
              opacity,
            }}
          >
            {row.text}
          </div>
        )),
      )}
    </RegionClip>
  );
};

// What a style may ask of the video besides its words (README, "What a style may ask of the picture"); add only what
// the look needs, and give the same `picture` to conform in the style's test:
// - picture: (lines, options, manifest) => t => a tone ('light' | 'dark' | null) or a state, e.g.
//     { tone: 'dark', grade: { saturate: 0 }, flash: 0.5, cut: { scale: 1.3, x: 0.5, y: 0.4 } }
//   at most 3 changes a second, a flash gone within 0.2 s.
// - the Scene gets `artwork` ({ src, over? }) when the picture is a still: `src` the cover's (the clean plate when the
//   video has a cut-out subject), `over` the subject's cut-out. Draw it with artworkFill / artworkImage (CSS) or
//   artworkLayers (SVG <image>s, preserveAspectRatio="xMidYMid slice") from ../artwork.ts, every layer in the same
//   box, never artwork.src alone, e.g. a piece of it in a shape exactly over the picture behind:
//     <div style={artworkFill(artwork, { width, height }, { x, y })} />  (inside a shape at x, y that clips it)
//   Without it, draw the type alone.
// - behind: true (or options => boolean) to be drawn behind the picture's cut-out subject, when the video has one.
export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
