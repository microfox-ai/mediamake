// glass-lens's bend: the picture an SVG displacement filter reads to bend what lies under the glass. Pure, with no JSX
// and no DOM, so it is tested in node. It is one small PNG, the same on every frame and every render, made here byte by
// byte (an uncompressed PNG), and handed to the filter's feImage as a data URI.
//
// The field is a lens's: over a unit disc, a point at distance r from the middle is drawn from the point at r·f(r)
// toward the middle, with f(r) = f0 + (1 − f0)·r², so the middle is magnified 1/f0 times and the rim is pressed
// together (the type bends round the edge as through a glass ball). The red channel holds the push along x, the green
// along y, each as 0.5 − u·(1 − r²)/2 (u the point's x from the middle, −1 to 1); outside the disc both are 0.5 (no
// push). The filter's scale, 2·R·(1 − f0) for a glass of radius R, turns that into pixels.

/** The map's side, px: enough that its steps are under half a pixel of push on any glass the style draws. */
export const MAP_SIDE = 128;

/** The push at a point of the unit square (u, v from −1 to 1) as the map stores it: red and green, 0 to 1. */
export const fieldAt = (u: number, v: number): [number, number] => {
  const r2 = u * u + v * v;
  if (r2 >= 1) return [0.5, 0.5];
  const k = 1 - r2;
  return [0.5 - (u * k) / 2, 0.5 - (v * k) / 2];
};

/** The filter's scale for a glass of radius `r` px bending with a middle magnified 1/f0 times. */
export const scaleOf = (r: number, f0: number) => 2 * r * (1 - f0);

/** Where the filter draws a point from: the point (x, y) px from the glass's middle, with the map as stored (8 bits). */
export const sourceOf = (x: number, y: number, r: number, f0: number): [number, number] => {
  const [red, green] = fieldAt(x / r, y / r).map(c => Math.round(c * 255) / 255);
  const s = scaleOf(r, f0);
  return [x + s * (red - 0.5), y + s * (green - 0.5)];
};

// ---- a PNG, uncompressed

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const adler32 = (bytes: Uint8Array) => {
  let a = 1;
  let b = 0;
  for (const x of bytes) {
    a = (a + x) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
};
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

const chunk = (type: string, data: Uint8Array): number[] => {
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  return [...u32(data.length), ...body, ...u32(crc32(body))];
};

/** A zlib stream of `raw` in stored (uncompressed) blocks. */
const zlibStored = (raw: Uint8Array): Uint8Array => {
  const out: number[] = [0x78, 0x01];
  for (let i = 0; i < raw.length || i === 0; i += 65535) {
    const part = raw.subarray(i, Math.min(raw.length, i + 65535));
    const last = i + 65535 >= raw.length ? 1 : 0;
    out.push(last, part.length & 255, part.length >>> 8, ~part.length & 255, (~part.length >>> 8) & 255);
    for (const b of part) out.push(b);
    if (!raw.length) break;
  }
  out.push(...u32(adler32(raw)));
  return Uint8Array.from(out);
};

/** An RGB PNG of `side` × `side` pixels, each from `pixel(x, y)` (0 to 255 each). */
export const pngOf = (side: number, pixel: (x: number, y: number) => [number, number, number]): Uint8Array => {
  const raw = new Uint8Array(side * (1 + 3 * side));
  for (let y = 0; y < side; y++) {
    const row = y * (1 + 3 * side);
    raw[row] = 0;
    for (let x = 0; x < side; x++) raw.set(pixel(x, y), row + 1 + 3 * x);
  }
  const head = new Uint8Array([...u32(side), ...u32(side), 8, 2, 0, 0, 0]);
  return Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', head), ...chunk('IDAT', zlibStored(raw)), ...chunk('IEND', new Uint8Array(0))]);
};

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export const base64 = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b = 0, c = 0] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
};

/** The lens's map, made once: the middle of each pixel sampled, blue left at 0.5. */
let made: string | null = null;
export const lensMap = (): string => {
  if (made) return made;
  const png = pngOf(MAP_SIDE, (x, y) => {
    const [r, g] = fieldAt(((x + 0.5) / MAP_SIDE) * 2 - 1, ((y + 0.5) / MAP_SIDE) * 2 - 1);
    return [Math.round(r * 255), Math.round(g * 255), 128];
  });
  made = `data:image/png;base64,${base64(png)}`;
  return made;
};
