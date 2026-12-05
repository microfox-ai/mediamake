// mm typo contact: a contact sheet of a rendered stretch, to look at a style's motion in one picture. Four frames a
// row, 1600 px wide: three rows of 12 frames spread over the clip (its first and last frames among them), then three
// rows of 12 frames in a row at 15 fps from its busiest second (or from the song time --burst names), each with its
// song time printed on it.
// The picking is pure (tested); makeContactSheet runs ffmpeg.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG } from './ff.ts';

/** Frames a sheet takes from each part, the run's frame rate, the cells a row, and the sheet's width. */
const COUNT = 12;
const RUN_FPS = 15;
const COLUMNS = 4;
const WIDTH = 1600;
/** The size each frame is shrunk to for measuring how much changes. */
const SMALL = { w: 64, h: 36 };

/** How much each frame differs from the one before (the sum of its grey levels' differences); the first gives 0. */
export const frameDiffs = (gray: Uint8Array, w: number, h: number): number[] => {
  const size = w * h;
  const frames = Math.floor(gray.length / size);
  const diffs = new Array<number>(frames).fill(0);
  for (let f = 1; f < frames; f++) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += Math.abs(gray[f * size + i] - gray[(f - 1) * size + i]);
    diffs[f] = sum;
  }
  return diffs;
};

/**
 * The first frame of the busiest second: the window of `fps` frames whose changes from frame to frame add up to the
 * most (the earliest of equal ones). A clip shorter than a second gives 0.
 */
export const busiestSecond = (diffs: number[], fps: number): number => {
  const n = Math.round(fps);
  if (diffs.length <= n) return 0;
  // the changes inside a window starting at s: into frames s+1 … s+n-1
  let sum = 0;
  for (let k = 1; k < n; k++) sum += diffs[k];
  let best = 0;
  let bestSum = sum;
  for (let s = 1; s + n <= diffs.length; s++) {
    sum += diffs[s + n - 1] - diffs[s];
    if (sum > bestSum) [best, bestSum] = [s, sum];
  }
  return best;
};

/**
 * The frames of a sheet, as frame numbers in the clip: 12 spread evenly from its first to its last, and 12 in a row at
 * 15 fps (every frame when the clip has 15 fps or fewer) from `busiest`, moved back when they would run past the end.
 */
export const contactFrames = (frames: number, fps: number, busiest: number): { spread: number[]; run: number[] } => {
  const last = frames - 1;
  const spread = Array.from({ length: COUNT }, (_, i) => Math.round((i * last) / (COUNT - 1)));
  const step = Math.max(1, fps / RUN_FPS);
  const span = Math.round((COUNT - 1) * step);
  const start = Math.max(0, Math.min(busiest, last - span));
  const run = Array.from({ length: COUNT }, (_, j) => Math.min(last, start + Math.round(j * step)));
  return { spread, run };
};

/** The clip's frame at song second `seconds`, for a run asked for by time (--burst); contactFrames keeps it inside the clip. */
export const burstFrame = (seconds: number, songStart: number, fps: number): number => Math.max(0, Math.round(seconds * fps) - songStart);

/** A frame's song time as printed on the sheet: frame `songFrame` of the song at `fps`. */
export const songTimeLabel = (songFrame: number, fps: number): string => `${(songFrame / fps).toFixed(2)} s`;

const ffmpeg = (args: string[], what: string, input?: Buffer) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', ...args], { maxBuffer: 1 << 28, input });
  if (r.status !== 0) throw new Error(`ffmpeg could not ${what}:\n${(r.stderr ?? '').toString().trim().split('\n').slice(-6).join('\n')}`);
  return r.stdout as Buffer;
};

const hasDrawtext = () => / drawtext /.test(spawnSync(FFMPEG, ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout ?? '');

/**
 * Writes the contact sheet of `clip` to `out` (a JPEG). `songStart` is the song frame of the clip's first frame, so
 * each frame is labelled with its song time. The run of frames in a row starts at the busiest second, or at song
 * second `burst` when given. Gives the song times of the cells in order, whether they are printed (an ffmpeg without
 * its text filter makes the sheet without them), and where the run starts and why.
 */
export const makeContactSheet = (
  clip: string,
  out: string,
  o: { fps: number; songStart: number; burst?: number },
): { times: string[]; printed: boolean; run: { at: string; why: 'busiest second' | '--burst' } } => {
  const gray = ffmpeg(['-i', clip, '-vf', `scale=${SMALL.w}:${SMALL.h},format=gray`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], 'read the clip');
  const diffs = frameDiffs(new Uint8Array(gray), SMALL.w, SMALL.h);
  if (!diffs.length) throw new Error(`No frames in ${clip}.`);
  const asked = o.burst !== undefined;
  const { spread, run } = contactFrames(diffs.length, o.fps, asked ? burstFrame(o.burst!, o.songStart, o.fps) : busiestSecond(diffs, o.fps));
  const cells = [...spread, ...run];
  const times = cells.map(f => songTimeLabel(o.songStart + f, o.fps));
  const printed = hasDrawtext();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-typo-contact-'));
  try {
    const cellWidth = WIDTH / COLUMNS;
    cells.forEach((frame, i) => {
      const label = printed ? `,drawtext=text='${times[i]}':fontcolor=white:fontsize=18:box=1:boxcolor=black@0.6:boxborderw=5:x=8:y=8` : '';
      ffmpeg(['-y', '-i', clip, '-vf', `select=eq(n\\,${frame}),scale=${cellWidth}:-2${label}`, '-frames:v', '1', path.join(tmp, `cell-${String(i).padStart(2, '0')}.png`)], `take frame ${frame}`);
    });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    ffmpeg(['-y', '-i', path.join(tmp, 'cell-%02d.png'), '-vf', `tile=${COLUMNS}x${cells.length / COLUMNS}`, '-frames:v', '1', '-q:v', '3', out], 'put the frames together');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return { times, printed, run: { at: songTimeLabel(o.songStart + run[0], o.fps), why: asked ? '--burst' : 'busiest second' } };
};
