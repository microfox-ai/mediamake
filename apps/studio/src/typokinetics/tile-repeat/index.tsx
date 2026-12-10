// tile-repeat: the sung words as a block of width-fitted rows, repeated as tiles in a grid that zooms out and back,
// turns into mirrored quarter tiles, or warps panel by panel; the top-left tile is the block to read. Everything about
// what is where and when is in plan.ts; this file draws `drawAt` for the frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, optionsOf, type Options } from './options';
import { drawAt, edgeOf, insideAlpha, plan, sliceOffsets, SLICES, trusted, type Block, type Drawn, type StylePlan, type Tile } from './plan';

/** The block's rows, in the block's own frame: drawn once a frame and used by every tile. */
const Rows: React.FC<{ block: Block; family: string; weight: number }> = ({ block, family, weight }) => (
  <>
    {block.rows.map((r, i) => (
      <div key={i} style={{ position: 'absolute', left: r.x, top: r.y, fontFamily: family, fontWeight: weight, fontSize: r.size, lineHeight: 1, whiteSpace: 'pre' }}>
        {r.text}
      </div>
    ))}
  </>
);

/** One tile: the rows under its map, cut into sideways-pushed strips when it is sliced. */
const TileView: React.FC<{ p: StylePlan; d: Drawn; tile: Tile; rows: React.ReactNode; strength: number }> = ({ p, d, tile, rows, strength }) => {
  const { block } = d.piece;
  const [a, b, c, dd, e, f] = tile.m;
  const sliced = tile.bend.amp > 1e-3;
  const offsets = sliced ? sliceOffsets(block, tile.bend) : [];
  const band = (block.y1 - block.y0) / SLICES;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: p.W,
        height: p.H,
        transformOrigin: '0 0',
        transform: `matrix(${a}, ${b}, ${c}, ${dd}, ${e}, ${f})`,
        opacity: strength * d.alpha,
      }}
    >
      {sliced
        ? offsets.map((dx, n) => {
            // each strip is cut in the block's own frame (inside the tile's map), so it bends with the tile
            const y0 = n === 0 ? -p.H : block.y0 + n * band;
            const y1 = n === SLICES - 1 ? 2 * p.H : block.y0 + (n + 1) * band;
            const clip = `polygon(${-p.W}px ${y0}px, ${2 * p.W}px ${y0}px, ${2 * p.W}px ${y1}px, ${-p.W}px ${y1}px)`;
            return (
              <div key={n} style={{ position: 'absolute', left: 0, top: 0, width: p.W, height: p.H, clipPath: clip, WebkitClipPath: clip }}>
                <div style={{ position: 'absolute', left: 0, top: 0, width: p.W, height: p.H, transform: `translateX(${dx}px)` }}>{rows}</div>
              </div>
            );
          })
        : rows}
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind, an unknown choice or one out of range gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => trusted(optionsOf(options)), [optionsKey]);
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
  const d = drawAt(p, t);
  if (!d) return null;
  // a script the font lacks falls back to the system's font, never to boxes
  const family = `"${font.family}", "Helvetica Neue", Arial, sans-serif`;
  const rows = <Rows block={d.piece.block} family={family} weight={o.weight} />;
  const ink = colours?.word ?? '#ffffff';
  const alt = colours?.accent || o.alt;
  const layer = (colour: string, clip?: string, inside = false) => (
    <div style={{ position: 'absolute', left: 0, top: 0, width, height, color: colour, ...(clip ? { clipPath: clip, WebkitClipPath: clip } : {}) }}>
      {d.tiles.map(tile => (
        <TileView key={`${tile.i}-${tile.j}`} p={p} d={d} tile={tile} rows={rows} strength={inside ? insideAlpha(tile) : tile.alpha} />
      ))}
    </div>
  );
  if (!d.window) return <RegionClip region={region} edge={edgeOf(region)}>{layer(ink)}</RegionClip>;
  // the window: the same tiles in the type's other colour inside the shape, the words' colour outside it
  const pts = d.window.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`);
  const inside = `polygon(${pts.map(q => q.replace(' ', 'px ') + 'px').join(', ')})`;
  const outside = `path(evenodd, "M0 0 H${width} V${height} H0 Z M${pts.join(' L')} Z")`;
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {layer(ink, outside)}
      {layer(alt, inside, true)}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
