// bloom-pulse: a held, centred stack of heavy capitals with a hot glow round the letters that swells on the beat and
// breathes between beats; at a handover the new words take the old ones' places row by row, and the picture is shown as
// its negative in stretches that turn with marked words (the video inverts it from `picture`), the letters turning
// with it. Everything about
// what is where and when is in plan.ts; this file draws the pose at the frame. The glow is one SVG filter over a copy
// of the stack: the letters blurred, their strength coloured from the outer colour to the colour close to the
// letters. The sharp letters lie on top, at full strength.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { hash } from '../random';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { edgeOf, FONT_OF, GAIN, inkOf, pictureOf, plan, poseAt, settle } from './plan';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => settle(optionsOf(options)), [optionsKey]);
  const face = FONT_OF[o.face];
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(face.family, { weight: String(face.weight) });
  const ready = useFontsReady(font.ready);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, face.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, face.weight],
  );
  const id = useMemo(() => `bloom-${hash(`${lines.map(l => l.id).join(',')}|${region.x},${region.y}`).toString(36)}`, [lines, region.x, region.y]);
  if (!p) return null;
  const pose = poseAt(p, t);
  if (!pose.rows.length) return null;
  const { ink, key } = inkOf(o, pose.turned, colours?.accent);
  // a script the font lacks falls back to the system's font, never to boxes
  const family = `"${font.family}", "Arial Black", sans-serif`;
  const text = (size: number, h: number): React.CSSProperties => ({ fontFamily: family, fontWeight: face.weight, fontSize: size, lineHeight: `${h}px`, whiteSpace: 'pre', textAlign: 'center' });
  const g = pose.glow;
  const pad = g ? Math.ceil(3 * g.blur + 2) : 0;
  const [edge, core] = [o.rgb.colour, o.rgb.core];
  const table = (i: number) => `${edge[i].toFixed(4)} ${core[i].toFixed(4)}`;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {g && g.strength > 0.005 && (
        <>
          <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
            <defs>
              <filter id={id} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
                <feGaussianBlur in="SourceAlpha" stdDeviation={g.blur.toFixed(2)} />
                <feColorMatrix type="matrix" values="0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 1 0" />
                <feComponentTransfer>
                  <feFuncR type="table" tableValues={table(0)} />
                  <feFuncG type="table" tableValues={table(1)} />
                  <feFuncB type="table" tableValues={table(2)} />
                  <feFuncA type="linear" slope={GAIN} intercept={0} />
                </feComponentTransfer>
              </filter>
            </defs>
          </svg>
          {/* the glow: one filter over a copy of the lit rows */}
          <div style={{ position: 'absolute', left: g.x - pad, top: g.y - pad, width: g.w + 2 * pad, height: g.h + 2 * pad, filter: `url(#${id})`, opacity: g.strength }}>
            {pose.rows
              .filter(r => !r.ghost)
              .map(r => (
                <div key={r.key} style={{ position: 'absolute', left: r.x - g.x + pad, top: r.y - g.y + pad, width: r.w, height: r.h, ...text(r.size, r.h), color: '#000', opacity: r.alpha }}>
                  {r.text}
                </div>
              ))}
          </div>
        </>
      )}
      {pose.rows.map(r => (
        <div key={r.key} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, ...text(r.size, r.h), color: ink, opacity: r.alpha }}>
          {r.words.map((w, i) => (
            <React.Fragment key={i}>
              {i > 0 ? ' ' : ''}
              {w.key ? <span style={{ color: key }}>{w.text}</span> : w.text}
            </React.Fragment>
          ))}
        </div>
      ))}
    </RegionClip>
  );
};

export default {
  Scene,
  defaults: DEFAULTS,
  picture: (lines, options, manifest) => pictureOf(lines, options, manifest),
} satisfies Typokinetic<Options>;
