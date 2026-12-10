// letter-mosaic: the picture seen again through a grid of small turned letters, with the words being sung on it as one
// plain reading copy in a clear window. Everything about what is where and when is in plan.ts (drawAt); this file
// draws it for the current frame as one SVG: the grid's letters are one mask (a <text> a grid row, each letter placed
// and turned by its own x, y and rotate values) over a deep floor tint and a lifted copy of the picture. It reads
// nothing from the picture's pixels: the picture is only drawn, through the letters.
import React, { useId, useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { artworkLayers } from '../artwork';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { drawAt, edgeOf, glyphRows, pictureFit, pictureOf, plan, tonesOf, trusted, type Tone } from './plan';

/** The one face: an even-width heavy face makes an even grid, and a plain copy. */
const FONT = 'JetBrains Mono';
const WEIGHT = 800;
/** Its capital height, as a part of the size (to turn each letter about its middle). */
const CAP = 0.73;
/** The key colour when the video gives neither an accent nor a hero colour: a warm red. */
const KEY = '#ff4b3a';
/** The words' colour when the video gives none. */
const PAPER = '#ffffff';
/** The copy's outline: dark, a sixth of its size wide, under the fill. */
const OUTLINE = 'rgba(8,8,10,0.92)';
// The picture inside the letters is lifted by a tone curve a layer (plan.ts tonesOf), then blended 'screen' over the
// floor tint: the plate and the cut-out subject apart, so the figure stands out of its ground.

/** A colour's hue and saturation from #rgb or #rrggbb; undefined for another form. */
const hueOf = (colour: string | undefined): { h: number; s: number } | undefined => {
  const m = colour?.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (!m) return undefined;
  const hex = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-6) return { h: 20, s: 0 };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s };
};

/** The deep floor tint under the picture in every letter: the key colour's hue at about a fifth lightness, a third saturated at most. */
const floorOf = (key: string) => {
  const c = hueOf(key) ?? { h: 18, s: 0.3 };
  return `hsl(${c.h.toFixed(0)} ${Math.round(Math.min(0.35, c.s) * 100)}% 20%)`;
};

/** A tone curve as an SVG transfer function's attributes. */
const funcOf = (tone: Tone) =>
  tone.type === 'gamma' ? { type: 'gamma', amplitude: 1, exponent: tone.exponent, offset: 0 } : { type: 'linear', slope: tone.slope, intercept: 0 };

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest, artwork }) => {
  const optionsKey = JSON.stringify(options);
  // as the plan takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(options), [optionsKey]);
  // the font loads once per page; the render waits for it before anything is measured
  const font = loadGoogleFont(FONT, { weight: String(WEIGHT) });
  const ready = useFontsReady(font.ready);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const id = `lm${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const p = useMemo(
    () =>
      ready ? plan({ lines, region, options: o, manifest, fps, aspect: width / height, measure: (text, size) => measure(text, font.family, size, 0, false, WEIGHT) }) : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, font.family, width, height],
  );
  if (!p) return null;
  const d = drawAt(p, t);
  if (!d.unit && !d.cells.length) return null;
  const family = `"${font.family}", sans-serif`;
  const paper = colours?.word || PAPER;
  const wanted = colours?.accent || colours?.hero || KEY;
  const key = wanted.trim().toLowerCase() === paper.trim().toLowerCase() ? KEY : wanted;
  const gs = p.glyphSize;
  // the grid's letters, one <text> a row in any script: each letter at its own place and turn
  const glyphs = glyphRows(p, d.cells, CAP).map(row =>
    row.spans ? (
      <text key={row.r} fontFamily={family} fontWeight={WEIGHT} fontSize={gs} fill="#fff" style={{ whiteSpace: 'pre' }}>
        {row.spans.map((g, i) => (
          <tspan key={i} x={g.x} y={g.y} rotate={g.rotate}>
            {g.text}
          </tspan>
        ))}
      </text>
    ) : (
      <text key={row.r} x={row.x} y={row.y} rotate={row.rotate} fontFamily={family} fontWeight={WEIGHT} fontSize={gs} fill="#fff" style={{ whiteSpace: 'pre' }}>
        {row.text}
      </text>
    ),
  );
  const fit = pictureFit(p, { width, height });
  const layers = artworkLayers(artwork);
  const tones = tonesOf(layers.length);
  const inner = { x: p.picture.x, y: p.picture.y, width: p.picture.w, height: p.picture.h };
  const angle = (p.phases[0] * 180) / Math.PI;
  const u = d.unit;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <defs>
          <mask id={`${id}-cells`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            {glyphs}
          </mask>
          {/* with no picture: two tones of the palette along the field */}
{tones.map((tone, k) => (
            <filter key={k} id={`${id}-tone${k}`} colorInterpolationFilters="sRGB" filterUnits="userSpaceOnUse" {...inner}>
              <feComponentTransfer>
                <feFuncR {...funcOf(tone)} />
                <feFuncG {...funcOf(tone)} />
                <feFuncB {...funcOf(tone)} />
              </feComponentTransfer>
            </filter>
          ))}
          <linearGradient id={`${id}-two`} gradientUnits="objectBoundingBox" gradientTransform={`rotate(${angle.toFixed(0)} 0.5 0.5)`}>
            <stop offset="0" stopColor={paper} />
            <stop offset="1" stopColor={key} />
          </linearGradient>
        </defs>
        {glyphs.length > 0 && (
          <g mask={`url(#${id}-cells)`}>
            <g style={{ isolation: 'isolate' }}>
              <rect {...inner} fill={floorOf(key)} />
              {layers.length > 0 ? (
                // the plate and the cut-out subject over it, in the same box, fitted over the grid
                <g style={{ mixBlendMode: 'screen' }}>
                  {layers.map((href, k) => (
                    // each layer through its own tone (the plate held down, the subject lifted), in the same box
                    <g key={href} filter={`url(#${id}-tone${k})`}>
                      <image href={href} x={0} y={0} width={width} height={height} preserveAspectRatio="xMidYMid slice" transform={`translate(${fit.tx} ${fit.ty}) scale(${fit.scale})`} />
                    </g>
                  ))}
                </g>
              ) : (
                <rect {...inner} fill={`url(#${id}-two)`} />
              )}
            </g>
          </g>
        )}
        {u && (
          // the reading copy: plain, still, its own colour with a dark outline under it, so its edge holds on any picture
          <g style={{ filter: `drop-shadow(0 0 ${(0.12 * u.size).toFixed(1)}px rgba(0,0,0,0.75))` }}>
            {u.rows.map((row, i) => (
              <text
                key={i}
                x={row.x}
                y={row.y + 0.5 * row.size + 0.5 * CAP * row.size}
                fontFamily={family}
                fontWeight={WEIGHT}
                fontSize={row.size}
                textLength={row.w}
                lengthAdjust="spacingAndGlyphs"
                fill={paper}
                stroke={OUTLINE}
                strokeWidth={row.size / 6}
                strokeLinejoin="round"
                paintOrder="stroke"
                style={{ whiteSpace: 'pre' }}
              >
                {row.words.map((w, k) => (
                  <tspan key={k} fill={w.key ? key : paper}>
                    {k ? ` ${w.text}` : w.text}
                  </tspan>
                ))}
              </text>
            ))}
          </g>
        )}
      </svg>
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS, picture: pictureOf } satisfies Typokinetic<Options>;
