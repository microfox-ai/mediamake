// subtitle-line: small captions in one place, swapped as sung, a key word in colour. Everything about what is where
// and when is in plan.ts; this file draws the plan at the frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { captionsAt, edgeOf, isKey, plan, resolve } from './plan';

const FALLBACK_KEY = '#ffd84a';
const FALLBACK_TEXT = '#ffffff';

/** The text-shadow that keeps small type readable: an outline (a ring of shadows) and/or a soft dark shadow, all in em. */
const edgeShadow = (o: Options['edge']): string | undefined => {
  const parts: string[] = [];
  if ((o.style === 'outline' || o.style === 'both') && o.width > 0) {
    const r = o.width;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      parts.push(`${(Math.cos(a) * r).toFixed(3)}em ${(Math.sin(a) * r).toFixed(3)}em 0 ${o.colour}`);
    }
  }
  if (o.style === 'shadow' || o.style === 'both') parts.push(`0 0.025em 0.03em ${o.colour}`, `0 0 0.07em ${o.colour}`, `0 0.04em 0.12em ${o.colour}`, `0 0.02em 0.35em ${o.colour}`, `0 0 0.6em ${o.colour}`);
  return parts.length ? parts.join(', ') : undefined;
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(optionsOf(options)), [optionsKey]);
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
  const live = captionsAt(p, t);
  if (!live.length) return null;
  const text = o.text.colour || colours?.word || FALLBACK_TEXT;
  const key = o.key.colour || colours?.hero || FALLBACK_KEY;
  const shadow = edgeShadow(o.edge);
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ caption, opacity, lift }) =>
        caption.rows.map((row, r) => (
          <div
            key={`${caption.id}-${r}`}
            style={{
              position: 'absolute',
              left: row.x,
              top: row.y + lift,
              width: row.w,
              height: row.h,
              // a script the font lacks falls back to the system's font, never to boxes
              fontFamily: `"${font.family}", sans-serif`,
              fontWeight: o.weight,
              fontSize: caption.size,
              lineHeight: p.vertical ? undefined : 1,
              whiteSpace: 'pre',
              ...(p.vertical && { writingMode: 'vertical-rl', textOrientation: 'mixed', letterSpacing: '0.05em', lineHeight: 1.15 }),
              textAlign: p.vertical ? undefined : 'left',
              color: text,
              textShadow: shadow,
              opacity,
            }}
          >
            {row.segs.map((seg, i) => (
              <span key={i} style={isKey(o.key.mode, seg, r, t) ? { color: key } : undefined}>
                {seg.text}
              </span>
            ))}
          </div>
        )),
      )}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
