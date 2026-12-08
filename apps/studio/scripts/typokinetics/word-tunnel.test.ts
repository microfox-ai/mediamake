// word-tunnel's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (poseAt: every word copy on a wall and every word of the copy to read, at a moment), frame by frame at 24, 30 and
// 60 fps, on the demo song (a stand-in of the demo project's lines, the same times) and on made-up fast songs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/word-tunnel/options.ts';
import {
  aimOf,
  boxesAt,
  CAP,
  CREEP_MAX,
  AFTER,
  CHANGES,
  FILL,
  FLOOR,
  KEY_ARRIVALS,
  MARGIN,
  plan,
  poseAt,
  rowAt,
  STRETCH,
  trusted,
  WHOLE,
  type Piece,
  type ReadPiece,
  type StylePlan,
  type Unit,
  type WallPiece,
} from '../../src/typokinetics/word-tunnel/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report has the table): the default covers 1a4c (a tunnel of words round a vanishing point) and
// 02c1 (one word on four walls round a doorway); deeper with more rows covers a809 (a deep tunnel of many rows round a
// hole); a floor and a ceiling with creep covers 7377 (a funnel of repeated words above and below that slowly shifts)
const VARIANTS = [{ rows: 10, depth: 0.8 }, { walls: 'floor-ceiling', creep: 0.6 }, { creep: 1 }];
conform('word-tunnel', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const FPS = [24, 30, 60];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
/** The demo project's region: the right half of the frame. */
const DEMO_REGION: Region = { x: 884, y: 0, width: 1012, height: 1080 };
const manifestOf = (duration = 60, lyrics: LyricLine[] = []) => ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next), or with no word times when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = 30) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });

/** The whole demo song (200.5 s): each line's start, end, word times, marked words and its words' letter counts; the
 * words are stand-ins of those lengths. */
const DEMO: [number, number, number[], number[], number[]][] = [[0.02,1.21,[0.02,0.7],[0],[4,3]],[2.04,3.05,[2.04,2.66],[0],[4,3]],[4.04,4.88,[4.04,4.66],[0],[3,3]],[6.02,6.74,[6.02,6.64],[0],[5,3]],[8,9.07,[8,8.68],[0],[4,3]],[9.78,10.95,[9.78,10.66],[0],[4,3]],[12.03,12.95,[12.03,12.68],[0],[3,3]],[13.78,16.04,[13.78,14,14.56],[2],[3,6,8]],[16.04,16.56,[16.04,16.4],[0],[7,3]],[16.56,17.04,[16.56,16.84],[0],[4,3]],[17.04,17.82,[17.04,17.34,17.44,17.52],[0],[5,2,1,6]],[18.04,18.84,[18.04,18.26,18.54],[0,2],[6,2,5]],[18.84,19.82,[18.84,18.92,19.04,19.34,19.42,19.56],[5],[2,3,6,2,3,5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[3],[5,3,1,3,4]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[4],[1,5,4,3,5]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[1,4],[1,4,3,3,8]],[22.86,23.98,[22.86,22.96,23.26,23.4],[2,3],[1,4,6,9]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[1],[1,7,2,4,6]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[2],[3,1,5,2,3,4]],[26.04,26.82,[26.04,26.46],[0],[8,9]],[26.82,27.88,[26.82,26.9,27,27.22,27.4,27.5],[2],[1,3,8,4,3,5]],[27.88,28.32,[27.88],[0],[7]],[28.32,28.94,[28.32,28.44,28.57],[1,2],[3,5,6]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[1],[1,8,2,1,7]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[3],[3,3,4,7,5]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[5],[2,3,4,6,3,6]],[31.84,32.84,[31.84,31.94,32.2,32.54],[2,3],[1,5,5,5]],[32.84,33.34,[32.84,32.9,33.08],[2],[1,5,5]],[33.34,33.88,[33.34,33.4,33.5],[2],[1,5,5]],[33.88,34.86,[33.88,34.04,34.34,34.47],[1,3],[1,5,5,4]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[5],[3,1,4,2,3,5]],[36.04,36.83,[36.04,36.34],[0,1],[6,7]],[36.83,37.94,[36.83,37.04,37.59],[1],[2,13,4]],[37.94,38.83,[37.94,38.2,38.46],[0,1],[5,9,8]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[1,4],[1,5,4,2,5]],[39.83,40.72,[39.83,39.96,40.28,40.4],[3],[1,6,3,6]],[40.72,41.94,[40.72,40.94,41.08,41.45],[2],[4,1,10,5]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[4],[1,6,4,2,4]],[42.78,43.78,[42.78,42.92,43.02,43.28,43.4,43.5],[5],[5,2,6,4,3,5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[1,3],[6,6,3,4]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[4],[3,3,3,3,7]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[4,5],[2,3,3,5,5,8]],[46.71,47.82,[46.71,46.9,47.02,47.2],[3],[4,3,6,9]],[47.82,48.84,[47.82,48,48.54],[2],[3,7,5]],[48.84,49.82,[48.84,49.01,49.54],[2],[3,7,6]],[49.82,50.82,[49.82,49.98,50.46],[2],[5,8,5]],[50.82,52.06,[50.82,50.94,51.04,51.56],[3],[4,3,5,7]],[52.06,52.82,[52.06,52.16,52.44,52.54],[3],[3,5,3,3]],[52.82,53.94,[52.82,52.94,53.04,53.34,53.54],[2,4],[4,3,3,2,4]],[53.94,54.86,[53.94,54.1,54.42],[1,2],[3,6,8]],[54.86,55.78,[54.86,54.94,55,55.44,55.66],[3,4],[3,3,8,3,4]],[55.78,56.84,[55.78,56,56.54],[2],[3,7,5]],[56.84,57.82,[56.84,57.01,57.56],[2],[3,7,6]],[57.82,58.82,[57.82,57.98,58.45],[2],[5,8,5]],[58.82,60.02,[58.82,58.94,59.04,59.54],[3],[4,3,5,7]],[60.14,60.82,[60.14,60.3,60.44,60.54],[3],[3,5,3,3]],[60.82,61.92,[60.82,60.92,61.04,61.32,61.56],[2,4],[4,3,3,2,4]],[61.92,62.86,[61.92,62.09,62.32],[1,2],[3,6,8]],[62.86,63.84,[62.86,62.94,63.09,63.44,63.66],[3,4],[3,3,8,3,4]],[64.02,64.81,[64.02,64.65],[0],[4,3]],[66.03,66.8,[66.03,66.65],[0],[4,3]],[68.04,68.78,[68.04,68.66],[0],[3,3]],[70.02,70.72,[70.02,70.64],[0],[5,3]],[72.04,72.8,[72.04,72.64],[0],[4,3]],[74.02,74.81,[74.02,74.68],[0],[4,3]],[76.03,76.74,[76.03,76.66],[0],[3,3]],[77.76,79.75,[77.76,78.02,78.54],[2],[3,6,8]],[79.75,80.84,[79.75,80.56],[0,1],[13,3]],[80.84,81.94,[80.84,80.94,81.08,81.52],[2],[3,3,9,5]],[81.94,82.84,[81.94,82.04,82.3,82.42,82.52],[4],[1,6,2,3,4]],[82.84,83.86,[82.84,82.94,83.02,83.2,83.38,83.47],[5],[3,1,4,3,3,6]],[83.86,84.84,[83.86,84.28,84.44,84.5],[0,3],[4,2,3,6]],[84.84,85.9,[84.84,84.95,85,85.33,85.54],[2],[2,3,6,2,6]],[85.9,86.92,[85.9,86.02,86.22,86.3,86.5],[4],[4,7,1,3,6]],[86.92,87.75,[86.92,87.04,87.34,87.47],[1,3],[3,4,4,6]],[87.75,88.78,[87.75,88.26,88.66],[0],[10,6,2]],[88.78,89.92,[88.78,88.92,89,89.34,89.44,89.54],[2],[4,3,6,2,3,5]],[89.92,90.74,[89.92,90,90.3,90.44,90.48],[4],[1,5,4,1,6]],[90.74,91.92,[90.74,90.94,91.02,91.28,91.4],[4],[3,1,8,3,5]],[91.92,92.8,[91.92,92.02,92.22,92.42,92.5],[1],[2,6,2,3,6]],[92.8,93.92,[92.8,92.92,93.02,93.34,93.42,93.54],[2],[4,1,6,2,3,5]],[93.92,95.06,[93.92,94.04,94.21,94.4,94.5],[1],[2,6,2,4,7]],[95.06,95.66,[95.06,95.32,95.4],[0,2],[5,3,5]],[95.66,96.82,[95.66,95.76,96.08,96.34,96.58],[2,3,4],[2,4,4,6,4]],[96.82,97.81,[96.82,96.95,97.02,97.2,97.52],[2],[3,3,5,4,6]],[97.81,98.84,[97.81,98.02,98.26,98.42,98.5],[1,2],[1,4,4,3,6]],[98.84,99.62,[98.84,98.94,99.04,99.28],[2,3],[3,1,6,5]],[99.88,100.82,[99.88,99.98,100.22,100.45],[1,2],[3,5,6,4]],[100.82,101.75,[100.82,100.92,101.04,101.18,101.4],[2,4],[3,3,3,3,7]],[101.75,102.62,[101.75,101.86,101.97,102.32,102.42],[2,4],[3,1,7,1,7]],[102.72,103.76,[102.72,102.92,103.04,103.22,103.32,103.44],[3,4,5],[3,3,3,6,3,4]],[103.76,104.78,[103.76,103.85,104.06,104.22,104.33,104.52],[2],[2,7,5,2,2,5]],[104.78,105.82,[104.78,104.92,105.02,105.2,105.52],[2],[4,3,4,3,4]],[105.82,106.84,[105.82,105.92,106.02,106.28,106.42],[2],[3,3,4,4,5]],[106.84,107.78,[106.84,106.95,107.32,107.42,107.54],[4],[3,4,2,3,4]],[107.78,108.84,[107.78,107.92,108.02,108.28,108.42],[2],[6,3,4,4,7]],[108.84,109.84,[108.84,109.04,109.32,109.44],[1],[3,4,3,6]],[109.84,110.8,[109.84,109.9,110.07,110.44,110.57],[2],[3,3,8,3,3]],[110.8,111.28,[110.8,110.9],[1],[3,7]],[111.28,111.84,[111.28,111.38,111.48],[2],[3,2,7]],[111.84,112.82,[111.84,112,112.34],[2],[3,7,5]],[112.82,113.82,[112.82,113,113.34],[2],[3,7,6]],[113.82,114.8,[113.82,114,114.45],[2],[5,8,5]],[114.8,115.92,[114.8,114.94,115.04,115.57],[3],[4,3,5,7]],[116.07,116.82,[116.07,116.17,116.44,116.54],[3],[3,5,3,3]],[116.82,117.92,[116.82,116.94,117.04,117.34,117.56],[2,4],[4,3,3,2,4]],[117.92,118.86,[117.92,118.08,118.44],[1,2],[3,6,8]],[118.86,119.78,[118.86,118.96,119.06,119.44,119.64],[3,4],[3,3,8,3,4]],[119.78,120.84,[119.78,120,120.52],[2],[3,7,5]],[120.84,121.82,[120.84,121,121.54],[2],[3,7,6]],[121.82,122.8,[121.82,122,122.44],[2],[5,8,5]],[122.8,123.92,[122.8,122.94,123.04,123.52],[3],[4,3,5,7]],[124.06,124.8,[124.06,124.12,124.44,124.56],[3],[3,5,3,3]],[124.8,125.92,[124.8,124.94,125.04,125.44,125.56],[2,4],[4,3,3,2,4]],[125.92,126.84,[125.92,126.09,126.31],[1,2],[3,6,8]],[126.84,127.88,[126.84,126.96,127.06,127.44,127.66],[3,4],[3,3,8,3,4]],[128,129.07,[128,128.68],[0],[4,3]],[130,131.08,[130,130.68],[0],[4,3]],[131.94,133.08,[131.94,132.68],[0],[3,3]],[134.02,135.07,[134.02,134.68],[0],[5,3]],[136.04,137.07,[136.04,136.74],[0],[4,3]],[137.99,138.68,[137.99,138.54],[0],[4,3]],[139.79,140.69,[139.79,140.05],[0],[3,3]],[141.8,143.9,[141.8,142.04,142.5],[2],[3,6,8]],[143.9,144.8,[143.9,143.96,144.02,144.36,144.47,144.58],[2],[3,3,5,3,3,5]],[144.8,145.85,[144.8,144.9,145,145.34,145.46,145.58],[2],[3,3,5,3,3,5]],[145.85,146.84,[145.85,145.92,146.08,146.34,146.42,146.52],[2],[3,3,4,2,3,5]],[146.84,147.8,[146.84,146.94,147.04,147.31,147.4,147.5],[2],[4,4,5,2,3,6]],[147.8,148.36,[147.8,147.94,148.04],[1,2],[3,3,7]],[148.36,148.88,[148.36,148.46],[0,1],[3,7]],[148.88,149.35,[148.88,149.06],[0,1],[3,7]],[149.35,149.86,[149.35,149.6],[0,1],[3,4]],[149.86,150.84,[149.86,149.92,150.06,150.34,150.42,150.56],[5],[3,3,4,2,4,4]],[150.84,151.84,[150.84,150.96,151.04,151.2,151.3,151.52],[2,5],[2,1,4,2,2,5]],[151.84,152.84,[151.84,151.92,152.06,152.2,152.3,152.56],[5],[1,5,4,2,2,5]],[152.84,153.82,[152.84,152.9,153.06,153.2,153.3,153.42],[5],[1,5,4,2,2,5]],[153.82,154.84,[153.82,153.92,154.04,154.35,154.54],[2,3],[3,3,5,3,7]],[154.84,155.73,[154.84,154.9,155,155.23],[2,3],[2,3,5,8]],[155.73,156.94,[155.73,156,156.3,156.4,156.5],[1,4],[2,6,3,3,6]],[156.94,157.92,[156.94,157.04,157.3,157.4,157.5],[1,4],[3,6,3,6,5]],[157.92,158.86,[157.92,158.06,158.33],[1,2],[3,6,8]],[158.86,159.33,[158.86,158.94,159.1],[2],[3,4,7]],[159.33,160.33,[159.33,159.96,160.08],[0,1,2],[7,2,4]],[161.84,162.84,[161.84,162.02,162.52],[2],[3,7,5]],[162.84,163.84,[162.84,163.01,163.54],[2],[3,7,6]],[163.84,164.8,[163.84,163.98,164.44],[2],[5,8,5]],[164.8,166.06,[164.8,164.94,165.04,165.54],[3],[4,3,5,7]],[166.06,166.82,[166.06,166.16,166.44,166.54],[3],[3,5,3,3]],[166.82,167.94,[166.82,166.92,167.04,167.42,167.54],[2,4],[4,3,3,2,4]],[167.94,168.86,[167.94,168.08,168.32],[1,2],[3,6,8]],[168.86,169.78,[168.86,168.96,169.06,169.47,169.64],[3,4],[3,3,8,3,4]],[169.78,170.82,[169.78,170,170.54],[2],[3,7,5]],[170.82,171.82,[170.82,171.02,171.56],[2],[3,7,6]],[171.82,172.82,[171.82,171.98,172.44],[2],[5,8,5]],[172.82,173.97,[172.82,172.94,173.04,173.54],[3],[4,3,5,7]],[174.08,174.82,[174.08,174.18,174.44,174.54],[3],[3,5,3,3]],[174.82,175.97,[174.82,174.94,175.04,175.42,175.54],[2,4],[4,3,3,2,4]],[175.97,176.86,[175.97,176.06,176.32],[1,2],[3,6,8]],[176.86,177.88,[176.86,176.96,177.06,177.47,177.66],[3,4],[3,3,8,3,4]],[178.02,179.07,[178.02,178.68],[0],[4,3]],[180.04,181.07,[180.04,180.7],[0],[4,3]],[182.04,182.94,[182.04,182.64],[0],[3,3]],[184.04,184.81,[184.04,184.62],[0],[5,3]],[186,187.07,[186,186.7],[0],[4,3]],[188.02,189.07,[188.02,188.7],[0],[4,3]],[190.05,190.94,[190.05,190.64],[0],[3,3]],[191.76,198.53,[191.76,192.02,192.48],[2],[3,6,8]],[199.56,200.49,[199.56,199.8,200.04],[0,1,2],[2,3,7]]];
const STAND_IN = 'abcdefghijklmnopqrstuvwxyz';
const demoSong = (): LyricLine[] =>
  DEMO.map(([start, end, times, marks, lengths], i) => {
    const texts = lengths.map((n, k) => STAND_IN.slice((i + k) % 7, ((i + k) % 7) + n));
    return line(`s${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '));
  });
const DEMO_END = 200.5;

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times));
    t = times[words - 1] + gap;
  }
  return out;
};
const SONGS: Record<string, LyricLine[]> = {
  'a fast verse (words 0.2 to 0.4 s apart)': (() => {
    const lines: LyricLine[] = [];
    let t = 1;
    for (let i = 0; i < 8; i++) {
      const gaps = [0.2, 0.35, 0.28, 0.4, 0.22];
      const times = gaps.map((_, k) => t + gaps.slice(0, k).reduce((a, b) => a + b, 0));
      lines.push(line(`v${i}`, 'we run before the thunder', t, times[4] + 0.3, times, 'we run before the <b>thunder</b>'));
      t = times[4] + 0.6;
    }
    return lines;
  })(),
  'a back-to-back verse (the next line 0.03 s after the last word)': run(10, 5, 0.3, 0.33),
  'a chant of two-word lines 0.5 s apart': run(20, 2, 0.25, 0.25),
  'a chant of two-word lines 0.3 s apart': run(20, 2, 0.15, 0.15),
  'a chant of two-word lines 0.25 s apart': run(20, 2, 0.125, 0.125),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
};

// ---------------------------------------------------------------- reading what is drawn, frame by frame

const texts = (u: Unit) => u.words.map(w => w.text).join(' ');
const reads = (ps: Piece[]) => ps.filter((d): d is ReadPiece => d.kind === 'read');
const wallsOf = (ps: Piece[]) => ps.filter((d): d is WallPiece => d.kind === 'wall');
const inside = (b: { x: number; y: number; w: number; h: number }, r: { x: number; y: number; w: number; h: number }, e = 0.5) =>
  Math.min(b.x + b.w, r.x + r.w) - Math.max(b.x, r.x) > e && Math.min(b.y + b.h, r.y + r.h) - Math.max(b.y, r.y) > e;

type Stat = { first: number; firstWhole: number; wholeFrames: number; restMoves: number; last: number };
/** What is drawn on the frames k / fps from `from` to `to`: each unit's first frame, its first whole frame (every word of
 * the copy to read at 0.9 strength or more and at rest), how many frames in a row it then stays whole, how far the copy
 * to read moves while it is whole; the frames that draw two units, wall copies drawn inside the window, wall words not
 * yet sung, and the most pieces drawn at once. */
const sweep = (p: StylePlan, fps: number, from = 0, to = DEMO_END, pose: (p: StylePlan, t: number) => Piece[] = poseAt) => {
  const byId = new Map(p.units.map(u => [u.id, u]));
  const stats = new Map<string, Stat>();
  const shared: number[] = [];
  const inWindow: string[] = [];
  const unsung: string[] = [];
  let most = 0;
  for (let k = Math.ceil(from * fps); k / fps < to; k++) {
    const t = k / fps;
    const ps = pose(p, t);
    most = Math.max(most, ps.length);
    const ids = [...new Set(ps.map(d => d.unit))];
    // a tunnel's walls stay until the next one's arrive (one change), so two units share a frame only that way: never two
    // copies to read, nor two units' walls
    if (new Set(reads(ps).map(d => d.unit)).size > 1 || new Set(wallsOf(ps).map(d => d.unit)).size > 1) shared.push(t);
    for (const id of ids) {
      const u = byId.get(id)!;
      const mine = ps.filter(d => d.unit === id);
      const rd = reads(mine);
      const whole = rd.length === u.words.length && rd.every(d => d.opacity >= 0.9 && Math.abs(d.scale - 1) < 1e-9);
      let s = stats.get(id);
      if (!s) {
        s = { first: t, firstWhole: Infinity, wholeFrames: 0, restMoves: 0, last: t };
        stats.set(id, s);
      }
      s.last = t;
      if (whole) {
        if (s.firstWhole === Infinity) s.firstWhole = t;
        s.wholeFrames++;
        for (const d of rd) {
          const r = u.read[d.word];
          s.restMoves = Math.max(s.restMoves, Math.abs(d.box.x - r.x), Math.abs(d.box.y - r.y), Math.abs(d.box.w - r.w), Math.abs(d.box.h - r.size));
        }
      }
      for (const d of wallsOf(mine)) {
        if (inside(d.box, u.window)) inWindow.push(`"${d.text}" of "${texts(u)}" at ${t.toFixed(3)} s`);
        if (u.words[d.word].sung > t + 1e-6) unsung.push(`"${d.text}" of "${texts(u)}" at ${t.toFixed(3)} s, sung at ${u.words[d.word].sung} s`);
      }
    }
  }
  return { stats, shared, inWindow, unsung, most };
};

/** The reading bars, read from a sweep: units first drawn over 0.2 s after (or before) their first word, words readable
 * over 0.2 s late, words drawn over 0.4 s early, units whole under 0.25 s, and the copy to read moving while it is whole. */
const bars = (p: StylePlan, fps: number, s: ReturnType<typeof sweep>, short = true) => {
  const out: string[] = [];
  for (const u of p.units) {
    const st = s.stats.get(u.id);
    const name = `"${texts(u)}" sung at ${u.words[0].sung} s`;
    if (!st) {
      out.push(`${name} never drawn`);
      continue;
    }
    if (Math.abs(st.first - u.words[0].sung) > LATE_CAP + 1e-6) out.push(`${name} first drawn at ${st.first.toFixed(3)} s`);
    for (const w of u.words) {
      if (st.firstWhole - w.sung > LATE_CAP + 1e-6) out.push(`"${w.text}" sung at ${w.sung} s, readable at ${st.firstWhole.toFixed(3)} s`);
      if (w.sung - st.first > 0.4 + 1e-6) out.push(`"${w.text}" sung at ${w.sung} s, drawn at ${st.first.toFixed(3)} s`);
    }
    if (short && st.wholeFrames / fps < WHOLE - 1e-6) out.push(`${name} whole ${st.wholeFrames} frames`);
    if (st.restMoves > 1e-6) out.push(`${name} moves ${st.restMoves.toFixed(2)} px while whole`);
  }
  return out;
};
const LATE_CAP = 0.2;

/** The most unit starts (full repaints of the tunnel) in any 1 s. */
const repaints = (starts: number[]) => {
  let most = 0;
  for (let a = 0, b = 0; a < starts.length; a++) {
    while (b < starts.length && starts[b] < starts[a] + 1 - 1e-9) b++;
    most = Math.max(most, b - a);
  }
  return most;
};

const cache = new Map<string, { p: StylePlan; s: ReturnType<typeof sweep> }>();
const demoAt = (given: unknown, fps: number) => {
  const key = `${JSON.stringify(given)}@${fps}`;
  if (!cache.has(key)) {
    const lines = demoSong();
    const p = planOf(lines, given, DEMO_REGION, manifestOf(DEMO_END, lines), fps);
    cache.set(key, { p, s: sweep(p, fps) });
  }
  return cache.get(key)!;
};

// ---------------------------------------------------------------- the reading bars

test('word-tunnel: the copy to read, on the whole demo and on fast made-up songs, at 24, 30 and 60 fps in every look: each unit first drawn within 0.2 s of its first word, every word readable within 0.2 s of being sung and never drawn more than 0.4 s before it, whole and still at least 0.25 s on drawn frames', () => {
  const rows: string[] = [];
  for (const fps of FPS)
    for (const given of LOOKS) {
      const { p, s } = demoAt(given, fps);
      const bad = bars(p, fps, s);
      assert.deepEqual(bad.slice(0, 6), [], `the demo at ${fps} fps, ${JSON.stringify(given)}`);
      for (const [name, lines] of Object.entries(SONGS)) {
        const q = planOf(lines, given, REGION, manifestOf(60), fps);
        const qs = sweep(q, fps, 0, 60);
        assert.deepEqual(bars(q, fps, qs).slice(0, 6), [], `${name} at ${fps} fps, ${JSON.stringify(given)}`);
        if (!given || !Object.keys(given).length) rows.push(`${name} at ${fps} fps: ${q.units.length} units, sizes ${q.units.map(u => u.words.length).join('')}, at most ${repaints(q.units.map(u => u.start))} repaints in 1 s`);
      }
    }
  console.log(rows.filter(r => r.includes('30 fps')).join('\n'));
  // need tests: a unit started 0.25 s late, one cut 0.1 s after it is whole, and a copy that wobbles while whole are caught
  const { p } = demoAt({}, 30);
  const late = { ...p, units: p.units.map((u, i) => (i === 3 ? { ...u, start: u.start + 0.25, whole: u.whole + 0.25 } : u)) };
  assert.ok(bars(late, 30, sweep(late, 30, 0, 30)).length > 0);
  const cut = { ...p, units: p.units.map((u, i) => (i === 3 ? { ...u, gone: u.whole + 0.1 } : u)) };
  assert.ok(bars(cut, 30, sweep(cut, 30, 0, 30)).some(b => b.includes('whole')));
  const early = { ...p, units: p.units.map((u, i) => (i === 40 ? { ...u, start: u.words.at(-1)!.sung - 0.5, whole: u.words.at(-1)!.sung - 0.45 } : u)) };
  assert.ok(bars(early, 30, sweep(early, 30, 30, 60)).some(b => b.includes('drawn at')), 'a word drawn 0.5 s early is caught');
  const wobble = (q: StylePlan, t: number) => poseAt(q, t).map(d => (d.kind === 'read' ? { ...d, box: { ...d.box, y: d.box.y + Math.sin(t * 9) } } : d));
  assert.ok(bars(p, 30, sweep(p, 30, 0, 30, wobble)).some(b => b.includes('moves')));
});

/** Words of the copy to read drawn under the floor (read from the drawn boxes once whole) or outside their window. */
const floorBad = (p: StylePlan, region: Region) => {
  const floor = FLOOR * Math.min(region.width, region.height);
  const out: string[] = [];
  for (const u of p.units) {
    for (const d of reads(poseAt(p, u.whole + 1e-4)).filter(d => d.unit === u.id))
      if (d.box.h < floor - 1e-6) out.push(`"${d.text}" of "${texts(u)}" at ${d.box.h.toFixed(1)} px (floor ${floor.toFixed(1)})`);
    for (const r of u.read)
      if (!(r.x >= u.window.x - 0.5 && r.x + r.w <= u.window.x + u.window.w + 0.5 && r.y >= u.window.y - 0.5 && r.y + r.size <= u.window.y + u.window.h + 0.5)) out.push(`"${r.text}" outside its window`);
  }
  return out;
};

test('word-tunnel: the copy to read is never under 0.045 of the region\'s shorter side, in three regions, and sits inside the window', () => {
  const regions: Region[] = [REGION, { x: 810, y: 440, width: 300, height: 200 }, { x: 0, y: 0, width: 360, height: 1080 }];
  for (const region of regions)
    for (const given of LOOKS) {
      const lines = demoSong();
      const p = planOf(lines, given, region, manifestOf(DEMO_END, lines), 30);
      assert.deepEqual(floorBad(p, region).slice(0, 3), [], `${JSON.stringify(region)} ${JSON.stringify(given)}`);
    }
  // a long word in a small region: the window grows to hold it at the floor
  const small = { x: 0, y: 0, width: 300, height: 200 };
  const p = planOf([line('a', 'incomprehensibilities', 1, 3, [1])], {}, small);
  assert.ok(p.units[0].size >= FLOOR * 200 - 1e-6 && p.units[0].k > 1 - DEFAULTS.depth, `the window is ${p.units[0].k.toFixed(2)} of the region`);
  // need tests: the same check, read from what is drawn, catches a plan whose copy to read is under the floor (the window
  // not grown: the long word drawn at the size the default window gives it) and one whose copy leaves the window
  const shrunk = { ...p, units: p.units.map(u => ({ ...u, read: u.read.map(r => ({ ...r, size: r.size * 0.6, w: r.w * 0.6 })) })) };
  assert.ok(floorBad(shrunk, small).some(b => b.includes('floor')));
  const out = { ...p, units: p.units.map(u => ({ ...u, read: u.read.map(r => ({ ...r, x: r.x - u.window.w })) })) };
  assert.ok(floorBad(out, small).some(b => b.includes('outside')));
});

// ---------------------------------------------------------------- the walls

test('word-tunnel: no wall copy is drawn inside the window (projected boxes), a wall holds only words of the unit already sung, and no frame draws two units, on the demo at 24, 30 and 60 fps in every look and in a small and a tall region', () => {
  for (const fps of FPS)
    for (const given of LOOKS) {
      const { s } = demoAt(given, fps);
      assert.deepEqual(s.inWindow.slice(0, 3), [], `${fps} fps ${JSON.stringify(given)}`);
      assert.deepEqual(s.unsung.slice(0, 3), [], `${fps} fps ${JSON.stringify(given)}`);
      assert.deepEqual(s.shared.slice(0, 3), [], `${fps} fps ${JSON.stringify(given)}: two units at once`);
    }
  for (const region of [{ x: 810, y: 440, width: 300, height: 200 }, { x: 0, y: 0, width: 360, height: 1080 }])
    for (const given of LOOKS) {
      const lines = demoSong().slice(0, 40);
      const p = planOf(lines, given, region, manifestOf(DEMO_END, lines), 30);
      const s = sweep(p, 30, 0, 40);
      assert.deepEqual([...s.inWindow, ...s.unsung, ...s.shared.map(String)].slice(0, 3), [], `${JSON.stringify(region)} ${JSON.stringify(given)}`);
    }
  // need tests: walls drawn deeper than the window, a word on the walls from its unit's start, and a unit kept 2 frames
  // into the next are each caught
  const { p } = demoAt({}, 30);
  const deep = { ...p, units: p.units.map(u => ({ ...u, k: u.k * 0.7 })) };
  assert.ok(sweep(deep, 30, 10, 20).inWindow.length > 0);
  const early = { ...p, units: p.units.map(u => ({ ...u, fills: u.fills.map(() => u.start) })) };
  assert.ok(sweep(early, 30, 10, 30).unsung.length > 0);
  const kept = { ...p, units: p.units.map(u => ({ ...u, gone: u.gone + 2 / 30 })) };
  assert.ok(sweep(kept, 30, 10, 30).shared.length > 0);
});

test('word-tunnel: a wall copy is never drawn wider than 1.6 times its own width in the wall\'s own units (a short word keeps gaps between its copies instead of becoming a bar), in every look', () => {
  let worst = 0;
  for (const given of LOOKS) {
    const { p } = demoAt(given, 30);
    for (const u of p.units) for (const list of Object.values(u.rowWords)) for (const r of list) worst = Math.max(worst, r.stretch);
  }
  console.log(`the most a wall copy is stretched across the wall on the demo: ${worst.toFixed(2)} times its own width`);
  assert.ok(worst <= STRETCH + 1e-9, `${worst.toFixed(2)}`);
  // need test: a one-letter word filling its whole place would be stretched far more
  const p = planOf([line('a', 'I', 1, 3, [1])], {}, DEMO_REGION);
  const r = Object.values(p.units[0].rowWords)[0][0];
  assert.ok(r.share < 1 && r.stretch / r.share > STRETCH * 1.2, `${r.share} ${r.stretch}`);
});

/** The starts of changes of the wall field, read from what is drawn frame by frame: a frame where the units whose walls
 * are drawn differ from the frame before (a tunnel's walls arriving or going), or where more than a tenth of the rows
 * seen on both frames show another word or colour (a row group taking a later word, a colour turn). A row fading at the
 * creep's wrap is no change. */
const fieldChanges = (p: StylePlan, fps: number, from = 0, to = DEMO_END, pose: (p: StylePlan, t: number) => Piece[] = poseAt) => {
  const total = p.walls.length * p.rows;
  let prev = new Map<string, string>();
  let prevUnits = new Set<string>();
  const out: number[] = [];
  for (let k = Math.ceil(from * fps); k / fps < to; k++) {
    const t = k / fps;
    const cur = new Map<string, string>();
    const units = new Set<string>();
    for (const d of wallsOf(pose(p, t))) {
      cur.set(`${d.wall}|${d.slot}`, `${d.unit}|${d.word}|${d.key}`);
      units.add(d.unit);
    }
    const unitsChanged = [...units].some(x => !prevUnits.has(x)) || [...prevUnits].some(x => !units.has(x));
    let differ = 0;
    for (const [key, v] of cur) if (prev.has(key) && prev.get(key) !== v) differ++;
    if (unitsChanged || differ > 0.1 * total) out.push(t);
    prev = cur;
    prevUnits = units;
  }
  return out;
};

/** Words of the copy to read that are gone at or before they are sung, and those on screen under 0.1 s after it. */
const afterSung = (p: StylePlan) => {
  const gone: string[] = [];
  const brief: string[] = [];
  for (const u of p.units)
    for (const w of u.words) {
      if (u.gone - w.sung <= 1e-9) gone.push(`"${w.text}"@${w.sung}`);
      if (u.gone - w.sung < AFTER - 1e-9) brief.push(`"${w.text}"@${w.sung}`);
    }
  return { gone, brief };
};

test('word-tunnel: the walls are one field: at most 3 changes of it start in any 1 s, counted across units on drawn frames, and at most 2 full repaints of the tunnel, on the whole demo at 24, 30 and 60 fps in every look; at most 3 key-colour arrivals a second', () => {
  const rows: string[] = [];
  for (const fps of FPS)
    for (const given of LOOKS) {
      const { p } = demoAt(given, fps);
      const most = repaints(p.units.map(u => u.start));
      const changes = fieldChanges(p, fps);
      const worst = repaints(changes);
      rows.push(`${fps} fps ${JSON.stringify(given)}: ${p.units.length} units, at most ${most} repaints and ${worst} wall changes in 1 s`);
      assert.ok(most <= 2, rows.at(-1));
      assert.ok(worst <= CHANGES, rows.at(-1));
      // a word joins the walls once it is sung, never before
      for (const u of p.units) u.fills.forEach((f, q) => assert.ok(!(f < u.words[q].sung - 1e-6), `"${u.words[q].text}" joins the walls at ${f} s, sung at ${u.words[q].sung} s`));
      const keyed = p.units.filter(u => u.keyColour).map(u => u.start);
      assert.ok(repaints(keyed) <= KEY_ARRIVALS);
    }
  console.log(rows.join('\n'));
  // need tests: the counter sees three starts in a second; a plan paced as at d66676a2 (each unit's later words joining as
  // they are sung, a third of a second apart within the unit, and a cut that empties the walls before the next ones slide
  // out) changes the field more than 3 times in a second
  assert.equal(repaints([0, 0.4, 0.8]), 3);
  const { p } = demoAt({}, 30);
  const paced = {
    ...p,
    units: p.units.map(u => {
      const fills = u.words.map(() => Infinity);
      let last = -Infinity;
      for (let q = 0; q < u.words.length; q++) {
        if (Number.isFinite(fills[q])) continue;
        const at = Math.ceil(Math.max(u.start, u.words[q].sung, last + 1 / 3) * 30 - 1e-6) / 30;
        if (at >= u.gone - 1e-6) break;
        for (let r = q; r < u.words.length; r++) if (u.words[r].sung <= at + 1e-6) fills[r] = at;
        last = at;
      }
      return { ...u, fills, wallsGone: u.gone };
    }),
  };
  assert.ok(repaints(fieldChanges(paced, 30, 14, 64)) > CHANGES, `${repaints(fieldChanges(paced, 30, 14, 64))}`);
});

test('word-tunnel: a lone letter ("I", "A") makes no wall rows: no wall row drawn on the demo carries a one-letter word, at 24, 30 and 60 fps in every look; rows map over the longer words, and a unit of lone letters only has no walls', () => {
  /** Wall rows drawn whose text is a single letter (a line of dashes), read frame by frame. */
  const dashes = (p: StylePlan, fps: number, from = 0, to = DEMO_END) => {
    const out: string[] = [];
    for (let k = Math.ceil(from * fps); k / fps < to && out.length < 3; k++)
      for (const d of wallsOf(poseAt(p, k / fps)))
        if (d.text.replace(/[^\p{L}\p{N}]/gu, '').length <= 1) {
          out.push(`"${d.text}" on the ${d.wall} wall at ${(k / fps).toFixed(3)} s`);
          break;
        }
    return out;
  };
  for (const fps of FPS) for (const given of LOOKS) assert.deepEqual(dashes(demoAt(given, fps).p, fps), [], `${fps} fps ${JSON.stringify(given)}`);
  const p = planOf([line('a', 'I was shooting', 1, 3, [1, 1.12, 1.4])], {}, DEMO_REGION);
  const u = p.units[0];
  assert.ok(!u.wall.includes(0) && u.wall[0] === 1, `rows over ${u.wall}`);
  assert.ok(u.fills[0] === u.fills[1] && u.base === 1 && u.fills[0] >= u.words[1].sung - 1e-6, `fills ${u.fills}, base ${u.base}`);
  const only = planOf([line('a', 'I', 1, 2, [1])], {}, DEMO_REGION);
  assert.deepEqual(wallsOf(poseAt(only, 1.5)), [], 'a lone letter alone makes no walls');
  // need test: rows mapped over every word, the lone letter's included, are caught
  const every = { ...p, units: p.units.map(v => ({ ...v, wall: v.words.map((_, q) => q), fills: v.fills.map(() => v.fills[0]) })) };
  assert.ok(dashes(every, 30, 0, 3).length > 0);
});

test('word-tunnel: only a marked word takes the key colour, on every unit of the demo (on the walls and in the copy to read), at 24, 30 and 60 fps in every look', () => {
  const keyBad = (p: StylePlan, pose: (p: StylePlan, t: number) => Piece[] = poseAt) => {
    const out: string[] = [];
    for (const u of p.units) {
      const ts = [u.whole, ...u.fills.filter(Number.isFinite).map(f => f + FILL), (u.whole + u.gone) / 2];
      for (const t of ts)
        for (const d of pose(p, t))
          if (d.unit === u.id && d.key && !u.words[d.word].key) out.push(`"${d.text}" of "${texts(u)}" at ${t.toFixed(3)} s`);
    }
    return out;
  };
  let keyed = 0;
  for (const fps of FPS)
    for (const given of LOOKS) {
      const { p } = demoAt(given, fps);
      assert.deepEqual(keyBad(p).slice(0, 3), [], `${fps} fps ${JSON.stringify(given)}`);
      keyed += p.units.filter(u => u.keyColour).length;
    }
  assert.ok(keyed > 0, 'some units take the key colour');
  // need test: an unmarked word given the key colour is caught
  const { p } = demoAt({}, 30);
  assert.ok(keyBad(p, (q, t) => poseAt(q, t).map(d => ({ ...d, key: true }))).length > 0);
});

test('word-tunnel: a unit\'s words stay on screen at least 0.1 s after they are sung (none gone at or before it), on the demo at 24, 30 and 60 fps in every look', () => {
  const rows: string[] = [];
  for (const fps of FPS)
    for (const given of LOOKS) {
      const { p } = demoAt(given, fps);
      const { gone, brief } = afterSung(p);
      rows.push(`${fps} fps ${JSON.stringify(given)}: ${gone.length} words gone at or before they are sung, ${brief.length} on screen under 0.1 s after`);
      assert.deepEqual([...gone, ...brief].slice(0, 3), [], rows.at(-1));
    }
  console.log(rows.filter(r => r.includes('{}')).join('\n'));
  // need test: a unit cut as its last word is sung is caught
  const { p } = demoAt({}, 30);
  const cut = { ...p, units: p.units.map((u, i) => (i === 50 ? { ...u, gone: u.words.at(-1)!.sung } : u)) };
  assert.ok(afterSung(cut).gone.length > 0);
});

test('word-tunnel: with creep the rows drift toward the viewer no faster than 1 row a second and loop without a jump: between neighbouring frames a row seen in both moves at most one creep step, the wrap included', () => {
  for (const creep of [0.3, 0.6, CREEP_MAX])
    for (const fps of FPS) {
      const lines = [line('a', 'hold', 1, 9, [1])];
      const p = planOf(lines, { creep }, REGION, manifestOf(20), fps);
      const u = p.units[0];
      const step = creep / fps;
      let wraps = 0;
      for (let slot = 0; slot < p.rows; slot++)
        for (let k = Math.ceil(u.fills[0] * fps); (k + 1) / fps < u.gone; k++) {
          const a = rowAt(p, u, slot, k / fps);
          const b = rowAt(p, u, slot, (k + 1) / fps);
          if (b.at < a.at) wraps++;
          if (a.alpha > 0 && b.alpha > 0) assert.ok(Math.abs(b.at - a.at) <= step + 1e-9, `slot ${slot} moves ${(b.at - a.at).toFixed(3)} rows at ${(k / fps).toFixed(3)} s`);
        }
      assert.ok(wraps > 0, 'a row wraps');
    }
  assert.equal(trusted({ creep: 2 }).creep, DEFAULTS.creep, 'a creep over the bound falls back');
  // need test: without the fades at the wrap a row is seen to jump
  const p = planOf([line('a', 'hold', 1, 9, [1])], { creep: 1 }, REGION, manifestOf(20), 30);
  const u = p.units[0];
  let jumps = 0;
  for (let k = 40; k < 200; k++) if (Math.abs(rowAt(p, u, 0, (k + 1) / 30).at - rowAt(p, u, 0, k / 30).at) > 1 / 30 + 1e-9) jumps++;
  assert.ok(jumps > 0);
});

test('word-tunnel: the same frame gives the same picture whatever frame came before, and no frame draws more than the cap of text elements', () => {
  const { p } = demoAt({}, 30);
  const ts = Array.from({ length: 200 }, (_, k) => 14 + k / 30);
  const forward = ts.map(t => poseAt(p, t));
  const shuffled = [...ts].reverse().map(t => poseAt(p, t)).reverse();
  assert.deepEqual(shuffled, forward);
  for (const fps of FPS) for (const given of [...LOOKS, { rows: 10, depth: 0.3 }]) assert.ok(demoAt(given, fps).s.most <= CAP, `${demoAt(given, fps).s.most} elements at ${fps} fps ${JSON.stringify(given)}`);
  console.log(`the most text elements drawn at once on the demo: ${LOOKS.map(g => `${demoAt(g, 30).s.most} (${JSON.stringify(g)})`).join(', ')}; rows 10, depth 0.3: ${demoAt({ rows: 10, depth: 0.3 }, 30).s.most}; cap ${CAP}`);
  // need test: a plan with more copies to a row than the cap allows is caught drawing over it
  const crowded = { ...p, units: p.units.map(u => ({ ...u, rowWords: Object.fromEntries(Object.entries(u.rowWords).map(([k, v]) => [k, v.map(r => ({ ...r, copies: 8 }))])) as Unit['rowWords'] })) };
  assert.ok(sweep(crowded, 30, 14, 24).most > CAP);
  // need test: a pose that remembers the frame before gives another picture out of order
  let last = 0;
  const stateful = (t: number) => {
    const out = poseAt(p, t).map(d => ({ ...d, box: { ...d.box, x: d.box.x + (t < last ? 1 : 0) } }));
    last = t;
    return out;
  };
  const a = ts.map(stateful);
  last = 0;
  assert.notDeepEqual([...ts].reverse().map(stateful).reverse(), a);
});

test('word-tunnel: the options are bounded: a wrong value, an unknown choice or one out of range falls back to the default, and rows give way to the region and the cap', () => {
  for (const [given, key] of [
    [{ rows: 1 }, 'rows'],
    [{ rows: 11 }, 'rows'],
    [{ depth: 0.9 }, 'depth'],
    [{ depth: 0.2 }, 'depth'],
    [{ creep: -1 }, 'creep'],
    [{ walls: 'three' }, 'walls'],
    [{ rows: 'many' }, 'rows'],
  ] as const)
    assert.deepEqual((trusted(optionsOf(given)) as Record<string, unknown>)[key], (DEFAULTS as Record<string, unknown>)[key], JSON.stringify(given));
  // a small region keeps fewer rows, never under 2
  const small = planOf([line('a', 'go', 1, 2, [1])], { rows: 10, depth: 0.8 }, { x: 0, y: 0, width: 300, height: 200 });
  const big = planOf([line('a', 'go', 1, 2, [1])], { rows: 10, depth: 0.8 });
  assert.ok(small.rows < big.rows && small.rows >= 2, `${small.rows} rows in 300 × 200, ${big.rows} in the right half`);
  console.log(`rows kept at rows 10, depth 0.8: ${big.rows} in the right half, ${small.rows} in 300 × 200, ${planOf([line('a', 'go', 1, 2, [1])], { rows: 10, depth: 0.8 }, { x: 0, y: 0, width: 360, height: 1080 }).rows} in 360 × 1080; default: ${planOf([line('a', 'go', 1, 2, [1])], {}, { x: 0, y: 0, width: 300, height: 200 }).rows} in 300 × 200`);
});

// ---------------------------------------------------------------- parts of a score

/** The demo song split into two parts, the lines alternating every `every` lines; this style draws the even groups
 * (`half` 1: the odd ones). */
const splitDemo = (every: number, half = 0) => {
  const all = demoSong().map((l, i) => ((Math.floor(i / every) + half) % 2 ? { ...l, metadata: { ...l.metadata, type: 'other' } } : l)) as LyricLine[];
  const parts = splitByScore(all, [], { default: 'word-tunnel' } as never, ['word-tunnel', 'other']);
  return { all, mine: parts.find(x => x.id === 'word-tunnel')!.lines };
};
/** The demo's sections (its manifest's). */
const SECTIONS: [string, number, number][] = [
  ['intro', 0, 15.589],
  ['verse-1', 15.589, 47.56],
  ['chorus-1', 47.56, 63.99],
  ['chant-1', 63.99, 79.56],
  ['verse-2', 79.56, 111.56],
  ['chorus-2', 111.56, 127.99],
  ['chant-2', 127.99, 143.57],
  ['bridge', 143.57, 161.57],
  ['chorus-3', 161.57, 177.99],
  ['chant-3', 177.99, 199.57],
  ['outro', 199.57, 200.5],
];
/** The demo with a section score: its choruses (or its verses) given to another style. */
const sectionDemo = (other: string) => () => {
  const all = demoSong();
  const sections = SECTIONS.map(([label, from, to]) => ({ label, from, to }));
  const parts = splitByScore(all, sections as never, { default: 'word-tunnel', [other]: 'other' } as never, ['word-tunnel', 'other']);
  return { all, mine: parts.find(x => x.id === 'word-tunnel')!.lines };
};
/** Under a split: units drawn past the next other part's line less 0.2 s and a frame, and the own words not drawn. */
const partFigures = (p: StylePlan, all: LyricLine[], mine: LyricLine[], fps: number) => {
  const own = new Set(mine.map(l => l.id));
  const others = all.filter(l => !own.has(l.id)).sort((a, b) => a.start - b.start);
  const over: string[] = [];
  for (const u of p.units) {
    const lastLine = Math.max(...u.lineIds.map(id => all.find(l => l.id === id)!.start));
    const other = others.find(l => l.start > lastLine + 1e-6);
    if (!other) continue;
    const bound = other.start - MARGIN - 1 / fps;
    const last = (Math.ceil(Math.max(u.gone, u.wallsGone) * fps - 1e-6) - 1) / fps;
    if (last > bound + 1e-6) over.push(`"${texts(u)}" to ${last.toFixed(3)} s, bound ${bound.toFixed(3)} s`);
  }
  const drawn = new Set(p.units.flatMap(u => u.words.map(w => w.sung)));
  const dropped = mine.flatMap(l => (l.words ?? []).filter(w => !drawn.has(w.start)).map(w => `${w.text}@${w.start}`));
  return { over, dropped };
};

test("word-tunnel: under a part split (the demo alternating every 1, 2 and 3 lines, either half, and a section score) at 24, 30 and 60 fps nothing of a part's unit is drawn past the other part's next line less 0.2 s and a frame, the time caps hold, and no own word is dropped", () => {
  const rows: string[] = [];
  let over = 0;
  let caps = 0;
  let dropped = 0;
  const splits: [string, () => { all: LyricLine[]; mine: LyricLine[] }][] = [
    ...[1, 2, 3].flatMap(every => [0, 1].map(half => [`every ${every}${half ? ' (the other half)' : ''}`, () => splitDemo(every, half)] as [string, () => { all: LyricLine[]; mine: LyricLine[] }])),
    ['a section score (the choruses another style\'s)', sectionDemo('chorus')],
    ['a section score (the verses another style\'s)', sectionDemo('verse')],
  ];
  for (const [name, split] of splits)
    for (const fps of FPS) {
      const { all, mine } = split();
      const p = planOf(mine, {}, DEMO_REGION, manifestOf(DEMO_END, all), fps);
      const f = partFigures(p, all, mine, fps);
      const s = sweep(p, fps);
      // the time caps hold everywhere; a unit is whole under 0.25 s only where the bound ends it (its last frame the last
      // the bound allows)
      const capsBad = bars(p, fps, s, false);
      const own = new Set(mine.map(l => l.id));
      for (const u of p.units) {
        const st = s.stats.get(u.id)!;
        if (st.wholeFrames / fps >= WHOLE - 1e-6) continue;
        const lastLine = Math.max(...u.lineIds.map(id => all.find(l => l.id === id)!.start));
        const other = all.filter(l => !own.has(l.id)).sort((a, b) => a.start - b.start).find(l => l.start > lastLine + 1e-6);
        const bound = other ? other.start - MARGIN - 1 / fps : Infinity;
        if (!(st.last + 1 / fps > bound + 1e-6)) capsBad.push(`"${texts(u)}" whole ${st.wholeFrames} frames, last drawn at ${st.last.toFixed(3)} s, not at its bound ${bound.toFixed(3)} s`);
      }
      over += f.over.length;
      dropped += f.dropped.length;
      caps += capsBad.length + s.shared.length;
      rows.push(`${name} at ${fps} fps: ${f.over.length} units past the bound, ${f.dropped.length} own words dropped of ${mine.reduce((a, l) => a + (l.words?.length ?? 0), 0)}, ${capsBad.length} time caps broken, ${p.units.filter(u => s.stats.get(u.id)!.wholeFrames / fps < WHOLE - 1e-6).length} units whole under 0.25 s`);
      if (f.over.length || capsBad.length) rows.push(`  ${[...f.over, ...capsBad].slice(0, 3).join('; ')}`);
    }
  console.log(rows.join('\n'));
  assert.equal(over, 0, rows.join('\n'));
  assert.equal(caps, 0, rows.join('\n'));
  // no own word is dropped under any split, nor under the plain score
  assert.equal(dropped, 0, rows.join('\n'));
  for (const fps of FPS) assert.deepEqual(partFigures(demoAt({}, fps).p, demoSong(), demoSong(), fps).dropped, []);
  // need test: a unit left out of the plan is counted as dropped words
  const one = splitDemo(1);
  const q = planOf(one.mine, {}, DEMO_REGION, manifestOf(DEMO_END, one.all), 30);
  assert.ok(partFigures({ ...q, units: q.units.slice(1) }, one.all, one.mine, 30).dropped.length > 0);
  // need test: a unit's gone pulled out to the next own unit's start is caught
  const { all, mine } = splitDemo(1);
  const p = planOf(mine, {}, DEMO_REGION, manifestOf(DEMO_END, all), 24);
  const stale = { ...p, units: p.units.map((u, i) => (p.units[i + 1] ? { ...u, gone: Math.max(u.gone, p.units[i + 1].start) } : u)) };
  assert.ok(partFigures(stale, all, mine, 24).over.length > 0);
});

// ---------------------------------------------------------------- the pace on the demo, for the report

test('word-tunnel: on the demo, how long a tunnel stands and how often its walls are full (every row holding text) for 0.25 s, by kind of stretch, at 24, 30 and 60 fps', () => {
  const stretches: Record<string, [number, number][]> = {};
  for (const [label, from, to] of SECTIONS) (stretches[label.replace(/-\d+$/, '')] ??= []).push([from, to]);
  const rows: string[] = [];
  for (const fps of FPS) {
    const { p } = demoAt({}, fps);
    for (const [kind, ranges] of Object.entries(stretches)) {
      const us = p.units.filter(u => ranges.some(([a, b]) => u.words[0].sung >= a && u.words[0].sung < b));
      const stands = us.map(u => u.gone - u.start).sort((a, b) => a - b);
      // full: every row of every wall holds text (read from what is drawn, the slide over) for 0.25 s before the cut;
      // own: every row holds its own word (every word of the unit on the walls) for 0.25 s
      const aim = aimOf(1 / fps);
      const full = us.filter(u => {
        const from = Math.ceil((u.fills[0] + u.slide) * fps - 1e-6) / fps;
        const need = p.walls.length * p.rows;
        let frames = 0;
        for (let t = from; t < u.gone - 1e-6; t += 1 / fps) {
          const slots = new Set(wallsOf(poseAt(p, t)).filter(d => d.unit === u.id).map(d => `${d.wall}${d.slot}`));
          frames = slots.size === need ? frames + 1 : 0;
          if (frames / fps >= aim - 1e-6) return true;
        }
        return false;
      }).length;
      const own = us.filter(u => u.fills.every(Number.isFinite) && u.gone - Math.max(...u.fills) - FILL >= aim - 1e-6).length;
      rows.push(`${kind} at ${fps} fps: ${us.length} units, the tunnel stands ${stands[stands.length >> 1]?.toFixed(2)} s (median), ${stands[0]?.toFixed(2)} s at the shortest; every row full for 0.25 s on ${full} of ${us.length}, every row its own word for 0.25 s on ${own}`);
      if (kind === "verse") assert.ok(full >= 0.6 * us.length, rows.at(-1));
    }
  }
  console.log(rows.join('\n'));
  assert.ok(rows.length === 3 * Object.keys(stretches).length);
});

test("word-tunnel: nothing is drawn on the demo's last frame nor before 0 s, and a tunnel is gone within 1.5 s of its line's end", () => {
  for (const fps of FPS) {
    const { p } = demoAt({}, fps);
    assert.deepEqual(poseAt(p, DEMO_END - 1 / fps), []);
    assert.deepEqual(poseAt(p, -0.05), []);
    const lines = demoSong();
    for (const u of p.units) {
      const end = Math.max(...u.lineIds.map(id => lines.find(l => l.id === id)!.end));
      assert.ok(Math.max(u.gone, u.wallsGone) <= end + 1.5 + 1e-6, `"${texts(u)}" stays to ${u.gone.toFixed(2)} s, its line ends at ${end} s`);
    }
  }
});
