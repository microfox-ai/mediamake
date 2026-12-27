// camera-fly's dust: fine motes hanging still in the space the camera flies through. Seen from a camera that moves
// they pass by, the near ones quicker than the far ones, and while the camera travels each draws out into a streak
// (where it was a moment ago to where it is now), so the travel reads as speed; on a hold they are almost still.
// A pure function of the song time, with no JSX: the motes are the same on every render, and index.tsx only draws
// what `dustAt` gives.
import { hash, rng } from '../random.ts';
import { cameraAt, type StylePlan } from './plan.ts';
import { len3, sub, toCamera, type V3 } from './space.ts';

/** How many motes hang in one cell of the space at `dust.amount` 1 (about one in eighty is in view at a time). */
export const MOTES = 9000;
/** The space repeats every CELL focal lengths each way, so there is dust wherever the camera goes. */
const CELL = 3.2;
/** A mote shows from NEAR to FAR focal lengths away, fading in over the first FADE_IN of it and out over the last FADE_OUT. */
const NEAR = 0.06;
const FADE_IN = 0.2;
const FAR = 1.55;
const FADE_OUT = 0.6;
/** A streak spans the camera's last SHUTTER seconds at `dust.streak` 1, and is never longer than LONGEST of the region's shorter side. */
const SHUTTER = 0.01;
export const LONGEST = 0.12;
/** On a hold the streaks are this much of their length; they grow to all of it over SETTLE seconds either side of a travel. */
const AT_REST = 0.25;
const SETTLE = 0.25;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/**
 * A mote as the camera sees it at a moment, in the camera's own space (x right, y down, z forward, px): where it is
 * (`head`), where it was a shutter ago as seen from now (`tail`: the same when it has not moved), how strongly it
 * shows (0 to 1) and how long its streak is on the screen, px.
 */
export type Mote = { head: V3; tail: V3; alpha: number; trail: number };

/** The motes' places in one cell, each coordinate 0 to 1, with a brightness of its own: seeded, the same on every machine. */
const cells = new Map<number, Float32Array>();
const cellOf = (count: number): Float32Array => {
  let cell = cells.get(count);
  if (!cell) {
    const r = rng(hash('camera-fly dust'));
    cell = new Float32Array(count * 4);
    for (let i = 0; i < cell.length; i += 4) {
      cell[i] = r();
      cell[i + 1] = r();
      cell[i + 2] = r();
      cell[i + 3] = 0.35 + 0.65 * r();
    }
    cells.set(count, cell);
  }
  return cell;
};

/** How much of a streak's length the dust has at t: all of it while the camera travels, AT_REST of it on a hold. */
const rushAt = (p: StylePlan, t: number): number => {
  let near = Infinity;
  for (const u of p.units) {
    // (inside a travel: 0; else how far to the nearest one)
    near = Math.min(near, t < u.start ? u.start - t : t <= u.whole ? 0 : t - u.whole);
    if (near === 0) break;
  }
  return AT_REST + (1 - AT_REST) * (1 - clamp(near / SETTLE));
};

/**
 * The dust in view at song time t, `presence` (0 to 1) being how strongly the phrases show (it comes and goes with
 * them: none in a gap of the song). [] with no dust asked for, no camera or nothing to show.
 */
export const dustAt = (p: StylePlan, t: number, presence: number): Mote[] => {
  const { amount, streak } = p.o.dust;
  const count = Math.round(MOTES * amount);
  if (!(count > 0) || !(presence > 0.003)) return [];
  const cam = cameraAt(p, t);
  if (!cam) return [];
  const F = p.F;
  const L = CELL * F;
  // where the camera was a shutter ago (the same place before the song starts)
  const shutter = SHUTTER * streak * rushAt(p, t);
  const before = (shutter > 0 && t - shutter >= 0 && cameraAt(p, t - shutter)) || cam;
  const cell = cellOf(count);
  const r = p.region;
  const longest = LONGEST * p.minSide;
  const out: Mote[] = [];
  const wrap = (v: number) => ((((v + L / 2) % L) + L) % L) - L / 2;
  for (let i = 0; i < cell.length; i += 4) {
    // the copy of this mote nearest the camera (the space repeats; a copy is swapped for the next far out of sight)
    const d: V3 = [wrap(cell[i] * L - cam.pos[0]), wrap(cell[i + 1] * L - cam.pos[1]), wrap(cell[i + 2] * L - cam.pos[2])];
    const dist = len3(d) / F;
    if (dist >= FAR || dist <= NEAR) continue;
    const world: V3 = [cam.pos[0] + d[0], cam.pos[1] + d[1], cam.pos[2] + d[2]];
    const head = toCamera(cam, world);
    if (head[2] <= NEAR * F) continue;
    const x = p.cx + (F * head[0]) / head[2];
    const y = p.cy + (F * head[1]) / head[2];
    if (x < r.x - longest || x > r.x + r.width + longest || y < r.y - longest || y > r.y + r.height + longest) continue;
    const alpha = presence * cell[i + 3] * clamp((dist - NEAR) / FADE_IN) * clamp((FAR - dist) / FADE_OUT);
    if (alpha <= 0.004) continue;
    let tail = before === cam ? head : toCamera(before, world);
    let trail = 0;
    if (tail !== head && tail[2] > NEAR * F) {
      trail = Math.hypot(p.cx + (F * tail[0]) / tail[2] - x, p.cy + (F * tail[1]) / tail[2] - y);
      // a streak longer than the longest is cut short from its tail
      if (trail > longest) {
        const k = longest / trail;
        const cut = sub(tail, head);
        tail = [head[0] + cut[0] * k, head[1] + cut[1] * k, head[2] + cut[2] * k];
        trail = longest;
      }
    } else tail = head;
    out.push({ head, tail, alpha, trail });
  }
  return out;
};
