// torn-paper: a phrase at a time in condensed capitals, handed over by strips of torn paper that pass across the
// region. Everything about what is where and when is in plan.ts (and the paper's shape in strip.ts); this file draws
// the plan at the frame, inside the region.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import type { LyricLine } from '../../kit/manifest';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { PictureWant, Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { checked, edgeOf, liveAt, papersAt, plan, slamScale, type Live } from './plan';

const sameColour = (a: string, b: string) => a.replace(/\s+/g, '').toLowerCase() === b.replace(/\s+/g, '').toLowerCase();

/** A colour's lightness, 0 to 1, for a #rgb or #rrggbb colour; null for any other. */
const lightness = (c: string): number | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const Phrase: React.FC<{ live: Live; t: number; o: Options; family: string; ink: string; hero: string; dark: boolean }> = ({ live, t, o, family, ink, hero, dark }) => {
  const { unit, rows, ring, drift } = live;
  const face: React.CSSProperties = {
    position: 'absolute',
    // a script the font lacks falls back to the system's font, never to boxes
    fontFamily: `"${family}", sans-serif`,
    fontWeight: o.weight,
    lineHeight: 1,
    whiteSpace: 'pre',
  };
  const shadow = dark ? undefined : '0 0.02em 0.12em rgba(0,0,0,0.4)';
  const key = unit.rows[unit.key];
  const settled = t >= unit.whole ? Math.min(1, (t - unit.whole) / 0.25) : 0;
  return (
    <div style={{ position: 'absolute', inset: 0, clipPath: live.clip !== null ? `path("${live.clip}")` : undefined }}>
      {unit.echoes.map((e, i) => (
        <div key={`e${i}`} style={{ ...face, left: e.x, top: e.y, fontSize: e.size, color: ink, opacity: e.alpha * (rows[unit.key] < 0 ? 0 : 1) }}>
          {e.text}
        </div>
      ))}
      {o.ghost &&
        settled > 0 &&
        key.words.map(i => {
          const w = unit.words[i];
          return (
            <div
              key={`g${i}`}
              style={{
                ...face,
                left: w.x + w.size * 0.06 * drift,
                top: w.y - w.size * 0.035 * drift,
                fontSize: w.size,
                color: ink,
                opacity: 0.22 * settled,
                filter: `blur(${(w.size * 0.02).toFixed(2)}px)`,
              }}
            >
              {w.text}
            </div>
          );
        })}
      {unit.rows.map((r, ri) => {
        const k = rows[ri];
        if (k < 0) return null;
        const sc = slamScale(k, r.swell);
        return (
          <div
            key={`r${ri}`}
            style={{
              position: 'absolute',
              inset: 0,
              transform: sc !== 1 ? `scale(${sc.toFixed(4)})` : undefined,
              transformOrigin: `${(r.x + r.w / 2).toFixed(1)}px ${(r.y + r.size / 2).toFixed(1)}px`,
              opacity: Math.min(1, k / 0.4),
            }}
          >
            {r.words.map(i => {
              const w = unit.words[i];
              return (
                <div key={i} style={{ ...face, left: w.x, top: w.y, fontSize: w.size, color: w.hero ? hero : ink, textShadow: shadow }}>
                  {w.text}
                </div>
              );
            })}
          </div>
        );
      })}
      {unit.ring && ring > 0 && (
        <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} width={1} height={1}>
          <path
            d={unit.ring.d}
            fill="none"
            // when the colour cap took the word's red, its ring is in the ink too
            stroke={unit.words[unit.ring.word]?.hero ? hero : ink}
            strokeWidth={unit.ring.width}
            strokeLinecap="round"
            strokeDasharray={unit.ring.length}
            strokeDashoffset={unit.ring.length * (1 - ring)}
          />
        </svg>
      )}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => checked(optionsOf(options)), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(o.font, { weight: String(o.weight) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () => (ready ? plan({ lines, region, options: o, manifest, fps, measure: (text, size) => measure(text, font.family, size, 0, false, o.weight) }) : null),
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family],
  );
  if (!p) return null;
  const live = liveAt(p, t);
  const papers = papersAt(p, t);
  if (!live.length && !papers.length) return null;
  const ink = o.ink || colours?.word || '#ffffff';
  const dark = (lightness(ink) ?? 1) < 0.4;
  // the hero colour is the video's, or the style's own red; never the same colour as the words
  const hero = colours?.hero && !sameColour(colours.hero, ink) ? colours.hero : o.hero.colour;
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(l => (
        <Phrase key={l.unit.id} live={l} t={t} o={o} family={font.family} ink={ink} hero={hero} dark={dark} />
      ))}
      {papers.length > 0 && (
        <svg
          width={width}
          height={height}
          // a soft shadow under the torn edges
          style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', filter: 'drop-shadow(0 0 10px rgba(0,0,0,0.45)) drop-shadow(0 3px 3px rgba(0,0,0,0.3))' }}
        >
          <defs>
            <linearGradient id="torn-paper-shade" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity={0.12} />
              <stop offset="0.55" stopColor="#000000" stopOpacity={0} />
              <stop offset="1" stopColor="#000000" stopOpacity={0.14} />
            </linearGradient>
          </defs>
          {papers.map(paper => {
            const light = (lightness(paper.colour) ?? 1) > 0.45;
            return (
              <g key={paper.key}>
                <path d={paper.paper} fill={paper.colour} />
                <path d={paper.paper} fill="url(#torn-paper-shade)" />
                <path d={paper.fibre} fill={light ? '#fdfcf8' : 'rgba(235,232,224,0.85)'} />
                {paper.specks && <path d={paper.specks} fill={light ? 'rgba(40,34,28,0.35)' : 'rgba(255,255,255,0.22)'} />}
              </g>
            );
          })}
        </svg>
      )}
    </RegionClip>
  );
};

/** Dark words want a light picture under them (the tear look); light or the video's own words take the picture as it is. */
const picture = (_lines: LyricLine[], options: Partial<Options>): ((t: number) => PictureWant) => {
  const o = checked(optionsOf(options));
  const l = o.ink ? lightness(o.ink) : null;
  const want: PictureWant = l !== null && l < 0.4 ? 'light' : null;
  return () => want;
};

export default { Scene, defaults: DEFAULTS, picture } satisfies Typokinetic<Options>;
