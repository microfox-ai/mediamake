/**
 * Small helpers every style needs so a frame is a pure function of time: the same frame number always
 * draws the same picture, whichever worker renders it and in whatever order.
 */

const hash = (seed: number | string): number => {
  const s = String(seed);
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
};

/**
 * A seeded random: `const r = rng('clouds'); r()` gives the same numbers on every frame and every
 * render. Use it wherever a style wants chance (speckle, wobble, scatter); never Math.random or the
 * clock. For a wobble that changes with each drawing of a stepped style, put the drawing's number in
 * the seed: `rng(`wing-${frame.drawing}`)`.
 */
export const rng = (seed: number | string): (() => number) => {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Time held on drawings: `stepped(t, 12)` moves 12 times a second (stop motion, a hand-drawn boil). */
export const stepped = (time: number, perSecond: number): number =>
  Math.floor(time * perSecond + 1e-6) / perSecond;

const textures = new Map<string, HTMLCanvasElement>();

/**
 * A texture painted once and reused on every frame (paper grain, woodgrain, a mud wall, glass
 * speckle): `ctx.drawImage(texture('paper', w, h, paintPaper), 0, 0)`. `paint` must be seeded (rng),
 * so each render worker paints the same one. Change the key when the texture's look changes.
 */
export const texture = (
  key: string,
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): HTMLCanvasElement => {
  const id = `${key}:${width}x${height}`;
  const had = textures.get(id);
  if (had) return had;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx, width, height);
  textures.set(id, canvas);
  return canvas;
};

export type Zone = { x0: number; y0: number; x1: number; y1: number };

/**
 * Where text is safe from an app's own buttons and captions. A vertical frame (9:16) uses the
 * Reels / Shorts zone, x 60–960 and y 250–1500 on 1080×1920; any other frame keeps a 5% margin.
 */
export const safeZone = (width: number, height: number): Zone =>
  height > width
    ? { x0: (width * 60) / 1080, x1: (width * 960) / 1080, y0: (height * 250) / 1920, y1: (height * 1500) / 1920 }
    : { x0: width * 0.05, x1: width * 0.95, y0: height * 0.05, y1: height * 0.95 };

/** Draws the safe zone over a frame, to check that every word sits inside it. Never in a final render. */
export const drawSafeZone = (ctx: CanvasRenderingContext2D, width: number, height: number): void => {
  const z = safeZone(width, height);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = 'rgba(255, 0, 80, 0.18)';
  ctx.fillRect(0, 0, width, z.y0);
  ctx.fillRect(0, z.y1, width, height - z.y1);
  ctx.fillRect(0, z.y0, z.x0, z.y1 - z.y0);
  ctx.fillRect(z.x1, z.y0, width - z.x1, z.y1 - z.y0);
  ctx.strokeStyle = 'rgba(255, 0, 80, 0.9)';
  ctx.lineWidth = Math.max(2, width / 540);
  ctx.setLineDash([width / 54, width / 108]);
  ctx.strokeRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0);
  ctx.restore();
};
