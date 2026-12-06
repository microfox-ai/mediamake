// The artwork in a style's own shapes: a piece of the picture inside a letter or a panel that sits exactly over the same
// piece of the picture behind it. Pure, with no JSX.
import type React from 'react';

/**
 * The style of a frame-sized layer of the artwork, placed so that it lines up with the frame: put it inside a shape
 * whose top-left corner is at frame point `at` (the shape clips it: overflow hidden, a clip-path, a mask), or use it
 * with `at` { x: 0, y: 0 } on a frame-sized element with `backgroundClip: 'text'` to fill letters. The picture is sized
 * as the video's cover sizes it (cover, centred, on the whole frame), from the frame's origin, not the shape's.
 *
 * It is a still copy: it does not follow the cover's motion (its slow zoom, kicks, shake or a re-crop), so over a
 * moving picture it drifts a little from the picture behind.
 */
export const artworkFill = (
  artwork: { src: string },
  frame: { width: number; height: number },
  at: { x: number; y: number },
): React.CSSProperties => ({
  position: 'absolute',
  left: 0 - at.x,
  top: 0 - at.y,
  width: frame.width,
  height: frame.height,
  backgroundImage: `url(${JSON.stringify(artwork.src)})`,
  backgroundSize: 'cover',
  backgroundPosition: 'center',
  backgroundRepeat: 'no-repeat',
});
