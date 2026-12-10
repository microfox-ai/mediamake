// The artwork in a style's own shapes: a piece of the picture inside a letter or a panel that sits exactly over the same
// piece of the picture behind it. Pure, with no JSX.
import type React from 'react';

/**
 * The picture a style gets: `src` the cover's still (a clean plate when the video cuts its subject out), `over` the
 * cut-out subject's still when the video has one that lies frame-aligned over the cover. Draw them together with
 * `artworkImage` or `artworkFill`, never `src` alone: alone it is the plate, without the subject.
 */
export type Artwork = { src: string; over?: string };

/**
 * The artwork's pictures, bottom to top: `[src]`, or `[src, over]` with the subject; an empty list with no artwork.
 * Draw every one in the same box with the same fit, the way the video draws the cover (cover-fit, centred: CSS
 * `background-size: cover`, SVG `preserveAspectRatio="xMidYMid slice"`), also when a style fits a part of the picture
 * into a shape, so the subject stays on its place in the plate. For SVG:
 *   {artworkLayers(artwork).map(src => <image key={src} href={src} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" />)}
 *
 * Both are still copies: neither follows the cover's motion (its slow zoom, kicks, shake, a re-crop) nor the subject's
 * own (its depth, tremor, dance or stages after the first).
 */
export const artworkLayers = (artwork: Artwork | undefined): string[] =>
  artwork ? [artwork.src, ...(artwork.over ? [artwork.over] : [])] : [];

/**
 * The CSS `background-image` value of the artwork: its layers top first, `url("over"), url("src")` (the subject on
 * top of the plate) when there is an `over`, else `url("src")`. Give every layer the same size and position (one
 * value of each: CSS repeats it), as `artworkFill` does. Still copies, as `artworkLayers` says.
 */
export const artworkImage = (artwork: Artwork): string =>
  artworkLayers(artwork)
    .reverse()
    .map(s => `url(${JSON.stringify(s)})`)
    .join(', ');

/**
 * The style of a frame-sized layer of the artwork, placed so that it lines up with the frame: put it inside a shape
 * whose top-left corner is at frame point `at` (the shape clips it: overflow hidden, a clip-path, a mask), or use it
 * with `at` { x: 0, y: 0 } on a frame-sized element with `backgroundClip: 'text'` to fill letters. The picture is sized
 * as the video's cover sizes it (cover, centred, on the whole frame), from the frame's origin, not the shape's; the
 * subject (`over`) is drawn over the plate with the same size and position (`artworkImage`).
 *
 * It is a still copy: it does not follow the cover's motion (its slow zoom, kicks, shake or a re-crop) or the subject's,
 * so over a moving picture it drifts a little from the picture behind.
 */
export const artworkFill = (
  artwork: Artwork,
  frame: { width: number; height: number },
  at: { x: number; y: number },
): React.CSSProperties => ({
  position: 'absolute',
  left: 0 - at.x,
  top: 0 - at.y,
  width: frame.width,
  height: frame.height,
  backgroundImage: artworkImage(artwork),
  backgroundSize: 'cover',
  backgroundPosition: 'center',
  backgroundRepeat: 'no-repeat',
});
