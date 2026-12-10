// blob-morph: one chunky word at a time made of goo. A few round blobs swell, the word comes up through them at its own
// places as one blobby lump, relaxes into sharp letters, rests with a slight wobble, and melts back into blobs that slide
// over and grow the next word. Everything about what is where and when is in plan.ts; this file draws the plan at the
// frame: the letters (each at its rest place, its opacity its form) and blobs as plain shapes in one container, and one
// SVG filter on that container that blurs them by the plan's goo strength and cuts the blur at a hard alpha edge (so
// near shapes fuse, and a faint letter is a small soft core), floods the result with the goo's colour and adds a thin
// rim and a soft shadow round it.
import React, { useId, useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { blobsAt, blurAt, drawnAt, edgeOf, filterAreaAt, gooAt, gooColourOf, letterPoseAt, plan, resolve, RIM, rimOf, SHADOW } from './plan';

/** The faces' weight: the boldest both have. */
const WEIGHT = 700;

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind, an unknown face or a morph out of range gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.face, { weight: String(WEIGHT) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  // one filter per drawing of the style: two parts on one screen never share one
  const filterId = `blob-morph-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, WEIGHT) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const drawn = drawnAt(p, t);
  const area = filterAreaAt(p, t);
  if (!drawn.length || !area) return null;
  const colour = gooColourOf(o, colours);
  const rim = rimOf(colour);
  const size = Math.max(...drawn.map(u => u.size));
  const goo = gooAt(p, t);
  const blur = Math.max(0.001, blurAt(p, t));
  // the alpha edge: soft enough at rest to keep the letters' own smooth edge, hard under the goo so blobs fuse cleanly
  const slope = 4 + 14 * Math.min(1, goo * 4);
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
        <defs>
          <filter id={filterId} filterUnits="userSpaceOnUse" x={area.x} y={area.y} width={area.width} height={area.height} colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation={blur} result="blur" />
            <feColorMatrix in="blur" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${slope} ${0.5 - 0.42 * slope}`} result="shape" />
            <feFlood floodColor={colour} result="fill" />
            <feComposite in="fill" in2="shape" operator="in" result="goo" />
            <feMorphology in="shape" operator="dilate" radius={Math.max(1, RIM * size)} result="fat" />
            <feFlood floodColor={rim} result="rimFill" />
            <feComposite in="rimFill" in2="fat" operator="in" result="rim" />
            <feGaussianBlur in="fat" stdDeviation={SHADOW.blur * size} result="soft" />
            <feOffset in="soft" dx={0} dy={SHADOW.drop * size} result="drop" />
            <feComposite in="rimFill" in2="drop" operator="in" result="shadowFull" />
            <feComponentTransfer in="shadowFull" result="shadow">
              <feFuncA type="linear" slope={SHADOW.opacity} />
            </feComponentTransfer>
            <feMerge>
              <feMergeNode in="shadow" />
              <feMergeNode in="rim" />
              <feMergeNode in="goo" />
            </feMerge>
          </filter>
        </defs>
      </svg>
      <div style={{ position: 'absolute', left: 0, top: 0, width, height, filter: `url(#${filterId})` }}>
        {blobsAt(p, t).map((b, i) => (
          <div key={`b${b.unit}-${i}`} style={{ position: 'absolute', left: b.x - b.r, top: b.y - b.r, width: 2 * b.r, height: 2 * b.r, borderRadius: '50%', background: '#000' }} />
        ))}
        {drawn.flatMap(u =>
          u.letters.map((l, i) => {
            const pose = letterPoseAt(p, u, l, t);
            if (!pose) return null;
            return (
              <div
                key={`${u.id}-${i}`}
                style={{
                  position: 'absolute',
                  left: pose.cx - l.w / 2,
                  top: pose.cy - u.size * 0.55,
                  width: l.w,
                  height: u.size,
                  transformOrigin: `${l.w / 2}px ${u.size * 0.55}px`,
                  transform: `rotate(${pose.turn}deg) scale(${pose.scale})`,
                  // a script the face lacks falls back to the system's font, under the same goo
                  fontFamily: `"${font.family}", sans-serif`,
                  fontWeight: WEIGHT,
                  fontSize: u.size,
                  lineHeight: 1,
                  whiteSpace: 'pre',
                  color: '#000',
                  // under the goo a faint letter blurs to a small core and a full one to its own blobby shape
                  opacity: pose.form,
                }}
              >
                {l.ch}
              </div>
            );
          }),
        )}
      </div>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
