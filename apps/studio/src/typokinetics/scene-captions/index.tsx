// scene-captions: small captions set by places in the picture, a new place for each caption, like film credits. The
// marked word of a caption is bold and in the accent colour. With `camera.on` the video re-frames the picture a little
// toward each caption's place (`picture`). Everything about what is where and when is in plan.ts; this file draws the
// plan at the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, liveAt, pictureOf, plan, resolve } from './plan';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
  // both weights load once per page; the render waits for them before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const keyFont = loadGoogleFont(o.font, { weight: String(o.keyWeight) });
  const both = useMemo(() => Promise.all([font.ready, keyFont.ready]), [font.ready, keyFont.ready]);
  const ready = useFontsReady(both);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            frame: { width, height },
            measure: (text, size) => measure(text, font.family, size, o.tracking, false, o.weight),
            measureKey: (text, size) => measure(text, font.family, size, o.tracking, false, o.keyWeight),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, width, height, font.family],
  );
  if (!p) return null;
  const live = liveAt(p, t);
  if (!live.length) return null;
  const word = o.colour || colours?.word || '#ffffff';
  const accent = colours?.accent || o.accent;
  // each caption that shows, with the pose of each of its beats: a caption is laid out once and builds in place
  const shown = new Map<string, { screen: (typeof live)[number]['screen']; d: (typeof live)[number]['d']; poses: Map<number, (typeof live)[number]['pose']> }>();
  for (const x of live) {
    const c = shown.get(x.d.slot.piece.id) ?? { screen: x.screen, d: x.d, poses: new Map() };
    c.poses.set(x.beat, x.pose);
    shown.set(x.d.slot.piece.id, c);
  }
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {[...shown.values()].map(({ screen, d, poses }) =>
        d.rows.map((row, r) => (
          <div
            key={`${d.slot.piece.id}-${r}`}
            style={{
              position: 'absolute',
              left: row.x,
              top: row.y,
              // a script the font lacks falls back to the system's font, never to boxes
              fontFamily: `"${font.family}", sans-serif`,
              fontSize: screen.size,
              letterSpacing: `${o.tracking}em`,
              lineHeight: 1,
              whiteSpace: 'pre',
              // a soft shadow for the small type over any part of the picture; no plate behind it
              textShadow: `0 0 ${screen.size * 0.35}px rgba(0,0,0,0.75), 0 ${screen.size * 0.05}px ${screen.size * 0.12}px rgba(0,0,0,0.6)`,
            }}
          >
            {row.segs.map((seg, i) => {
              // a word not come in yet keeps its room (opacity 0), so nothing drawn moves when it arrives
              const pose = poses.get(seg.beat) ?? { opacity: 0, dx: 0, dy: 0 };
              return (
                <span
                  key={i}
                  style={{
                    position: 'relative',
                    left: pose.dx,
                    top: pose.dy,
                    opacity: pose.opacity,
                    fontWeight: seg.key ? o.keyWeight : o.weight,
                    color: seg.key && d.slot.accent ? accent : word,
                  }}
                >
                  {seg.text}
                </span>
              );
            })}
          </div>
        )),
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS, picture: pictureOf } satisfies Typokinetic<Options>;
