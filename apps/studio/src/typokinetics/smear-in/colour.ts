// A little colour mixing for the smear's tint. Pure.

/** A colour as red, green and blue (0 to 255) when it is written as #rgb or #rrggbb. */
export const rgbOf = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

/** `a` mixed with `b`, `k` of the way (0 gives a, 1 gives b). A colour that is not #hex switches at the half. */
export const mix = (a: string, b: string, k: number): string => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return k >= 0.5 ? b : a;
  const q = Math.max(0, Math.min(1, k));
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * q)).join(',')})`;
};
