// balloon-letters's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (poseAt: each letter's map, strength and surface at a moment), frame by frame at 24, 30 and 60 fps.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/balloon-letters/options.ts';
import { midOf, paintOf, rimOf } from '../../src/typokinetics/balloon-letters/paint.ts';
import {
  aimOf,
  boxesAt,
  CHANGES,
  coloursOf,
  ENTER,
  LETTER,
  contrast,
  FLOOR,
  HANDOVER_FRAMES,
  hueGap,
  hueOf,
  KEY_ARRIVALS,
  KEY_HUE_GAP,
  MARGIN,
  offRest,
  OWN_KEY,
  PALETTE,
  parseColour,
  plan,
  poseAt,
  REST,
  SQUASH_TIME,
  trusted,
  WHOLE,
  type Drawn,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/balloon-letters/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report has the table): the default covers 9201, 76e6, 1322, d110 and dc2e (coloured gloss, a
// colour a line, gold key words, letters bouncing in, a change of surface on held words); Modak in pearl (cc82, 1975);
// chrome with a strong squash (e22e, 1975); one purple, a strong squash, no swap (60b3, d110); one pink, still once
// landed (5482); one aqua (4b04, 9190)
const VARIANTS = [
  { face: 'Modak', material: 'pearl' },
  { material: 'chrome', squash: 1 },
  { gloss: '#8f6bff', squash: 1, swap: false },
  { gloss: '#ff4fa3', squash: 0, swap: false },
  { gloss: '#22d3c5' },
];
conform('balloon-letters', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
/** The demo project's region: the black space right of the archer. */
const DEMO_REGION: Region = { x: 884, y: 0, width: 1012, height: 1080 };
/** The demo's beats: a steady 120 bpm. */
const BEATS = Array.from({ length: 401 }, (_, k) => ({ t: 0.088 + 0.4985 * k, strength: 0.3 }));
const manifestOf = (duration = 60, lyrics: LyricLine[] = [], beats = BEATS) =>
  ({ lyrics, beats: { bpm: beats.length ? 120 : null, list: beats }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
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
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
  'a line of 12 words at 0.3 s a word': run(2, 12, 0.3, 0.6),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
};

// ---------------------------------------------------------------- reading what is drawn, frame by frame

type Stat = {
  first: number;
  firstWhole: number;
  wholeFrames: number;
  runOver: boolean;
  restWorst: number;
  restMoves: number;
  changes: number[];
  material: string;
  wasOff: boolean;
  lastSquash: number;
  keyAt: number;
};
/** What is drawn on the frames k / fps from `from` to `to`: each unit's first frame, its first whole frame (every letter drawn
 * at 0.9 strength or more and at rest), how many frames in a row it then stays whole, how far its letters move while it
 * rests (landed, before its exit, outside a squash), every change of its look (a new surface, a squash starting), when its
 * key colour arrives, and the frames that draw two units. */
const sweep = (p: StylePlan, fps: number, from = 0, to = DEMO_END) => {
  const byId = new Map(p.units.map(u => [u.id, u]));
  const stats = new Map<string, Stat>();
  const shared: { t: number; ids: string[] }[] = [];
  for (let k = Math.ceil(from * fps); k / fps < to; k++) {
    const t = k / fps;
    const drawn = poseAt(p, t);
    const groups = new Map<string, typeof drawn>();
    for (const d of drawn) groups.set(d.unit, [...(groups.get(d.unit) ?? []), d]);
    if (groups.size > 1) shared.push({ t, ids: [...groups.keys()] });
    for (const [id, ds] of groups) {
      const u = byId.get(id)!;
      let s = stats.get(id);
      if (!s) {
        s = { first: t, firstWhole: Infinity, wholeFrames: 0, runOver: false, restWorst: 0, restMoves: 0, changes: [], material: ds[0].material, wasOff: false, lastSquash: -Infinity, keyAt: Infinity };
        stats.set(id, s);
      }
      const off = Math.max(...ds.map(d => offRest(p, d)));
      const whole = ds.length === u.letters.length && ds.every(d => d.opacity >= 0.9) && off <= REST + 1e-9;
      if (whole && !s.runOver) {
        if (s.firstWhole === Infinity) s.firstWhole = t;
        s.wholeFrames++;
      } else if (!whole && s.firstWhole < Infinity) s.runOver = true;
      if (ds.some(d => d.key) && s.keyAt === Infinity) s.keyAt = t;
      const squashing = u.changes.some(c => c.kind === 'squash' && t >= c.t - 1e-9 && t < c.t + SQUASH_TIME);
      if (t >= u.whole - 1e-9 && t < u.exit && !squashing) {
        s.restWorst = Math.max(s.restWorst, off);
        if (off > 0.002) s.restMoves++;
      }
      if (ds[0].material !== s.material) {
        s.changes.push(t);
        s.material = ds[0].material;
      }
      // a squash is one change: leaving rest, however often its swing then crosses rest before it settles
      const isOff = t >= u.whole && t < u.exit && off > REST + 1e-9;
      if (isOff && !s.wasOff && !(s.lastSquash > t - SQUASH_TIME)) {
        s.changes.push(t);
        s.lastSquash = t;
      }
      s.wasOff = isOff;
    }
  }
  return { stats, shared };
};
const within = (times: number[], cap: number) => times.every(a => times.filter(b => b >= a - 1e-9 && b < a + 1 - 1e-9).length <= cap);
const texts = (u: Unit) => u.words.map(w => w.text).join(' ');

/** The demo's sections, by a unit's start. */
const SECTIONS: Record<string, [number, number][]> = {
  verse: [[15.9, 47.7], [79.7, 111.75]],
  chorus: [[47.7, 63.95], [111.75, 127.95], [161.7, 178]],
  bridge: [[143.8, 161.7]],
};
/** A letter's squash or stretch: its map's long side over its short side, less 1 (0 for a letter only scaled or turned). */
const stretchOf = (m: number[]) => {
  const [a, b, c, d] = m;
  const p = a * a + b * b + c * c + d * d;
  const q = Math.sqrt(Math.max(0, p * p - 4 * (a * d - b * c) ** 2));
  const hi = Math.sqrt((p + q) / 2);
  const lo = Math.sqrt(Math.max(1e-12, (p - q) / 2));
  return hi / lo - 1;
};
/** Per section, on drawn frames: the share of units that land in a surface other than gloss, and the share that show a
 * squash or stretch of 8 % or more on 3 or more drawn frames (entrance, beat or exit; never inside the 0.25 s whole). */
const showing = (p: StylePlan, fps: number) => {
  const surface = new Map<string, string>();
  const frames = new Map<string, number>();
  for (let k = 0; k / fps < DEMO_END; k++) {
    const seen = new Set<string>();
    for (const d of poseAt(p, k / fps)) {
      if (!surface.has(d.unit)) surface.set(d.unit, d.material);
      if (!seen.has(d.unit) && stretchOf(d.m) >= 0.08) {
        seen.add(d.unit);
        frames.set(d.unit, (frames.get(d.unit) ?? 0) + 1);
      }
    }
  }
  const out: Record<string, { units: number; surface: number; motion: number }> = {};
  for (const [name, spans] of Object.entries(SECTIONS)) {
    const us = p.units.filter(u => spans.some(([a, b]) => u.start >= a && u.start < b));
    out[name] = {
      units: us.length,
      surface: us.filter(u => surface.has(u.id) && surface.get(u.id) !== 'gloss').length / us.length,
      motion: us.filter(u => (frames.get(u.id) ?? 0) >= 3).length / us.length,
    };
  }
  return out;
};


/** The reading bars on every unit of a plan, read from the frames drawn at `fps`. */
const readingBars = (p: StylePlan, fps: number, name: string, to: number) => {
  const { stats, shared } = sweep(p, fps, 0, to);
  const F = 1 / fps;
  const late: number[] = [];
  for (const u of p.units) {
    const s = stats.get(u.id);
    assert.ok(s, `${name}: "${texts(u)}" is never drawn at ${fps} fps`);
    const lateness = s.first - u.words[0].sung;
    late.push(lateness);
    assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `${name} at ${fps} fps: "${texts(u)}" first drawn ${lateness.toFixed(3)} s from its first word`);
    for (const w of u.words) assert.ok(w.sung - s.first <= 0.4 + 1e-6, `${name} at ${fps} fps: "${w.text}" drawn ${(w.sung - s.first).toFixed(3)} s before it is sung`);
    assert.ok(s.firstWhole <= u.words[0].sung + 0.2 + 1e-6, `${name} at ${fps} fps: "${texts(u)}" readable only ${(s.firstWhole - u.words[0].sung).toFixed(3)} s after it is sung`);
    assert.ok(s.wholeFrames * F >= WHOLE - 1e-6, `${name} at ${fps} fps: "${texts(u)}" at ${u.start.toFixed(2)} s whole for ${s.wholeFrames} frames`);
    assert.ok(s.restWorst <= REST + 1e-9, `${name} at ${fps} fps: "${texts(u)}" moves ${(s.restWorst * 100).toFixed(1)} % of its size while it rests`);
    assert.ok(within(s.changes, CHANGES), `${name} at ${fps} fps: "${texts(u)}" changes its look more than ${CHANGES} times in a second: ${s.changes.map(c => c.toFixed(2)).join(', ')}`);
    assert.ok(!s.changes.some(c => c < s.firstWhole + WHOLE - 1e-6), `${name} at ${fps} fps: "${texts(u)}" changes within its first ${WHOLE} s whole`);
  }
  // no drift: a unit is never first drawn later than 0.16 s after its first word (a frame of rounding aside), however
  // long the song
  assert.ok(Math.max(...late) <= 0.16 + F + 1e-6, `${name}: first drawn up to ${Math.max(...late).toFixed(3)} s late`);
  // two units only at a handover: the old one squashing away, still there at most 2 frames after the new one starts and
  // gone before it has landed
  // (in each run: the main run, and the words sung over a held word, which show beside it in their own row)
  const byId = new Map(p.units.map(u => [u.id, u]));
  for (const { t, ids: both } of shared)
    for (const ids of [both.filter(id => !byId.get(id)!.over), both.filter(id => byId.get(id)!.over)].filter(x => x.length > 1)) {
    assert.ok(ids.length === 2, `${name}: ${ids.length} units at ${t.toFixed(2)} s`);
    const [a, b] = ids.map(id => byId.get(id)!).sort((x, y) => x.start - y.start);
    assert.ok(a.handover && t >= a.exit - 1e-9 && t < b.whole, `${name} at ${fps} fps: "${texts(a)}" and "${texts(b)}" both drawn at ${t.toFixed(2)} s`);
    assert.ok(a.gone - b.start <= HANDOVER_FRAMES * p.frame + 1e-9, `${name}: "${texts(a)}" stays ${((a.gone - b.start) / p.frame).toFixed(1)} frames into the next`);
  }
  // key colours arrive at most 3 times a second across the screen
  const keys = [...stats.values()].map(s => s.keyAt).filter(Number.isFinite);
  assert.ok(within(keys, KEY_ARRIVALS), `${name} at ${fps} fps: over ${KEY_ARRIVALS} key-colour arrivals in a second`);
  return { stats };
};

// ---------------------------------------------------------------- the reading bars

for (const fps of [24, 30, 60])
  test(`balloon-letters: the whole demo song at ${fps} fps, in every look: drawn within 0.2 s of the first word, no word over 0.4 s early, readable by 0.2 s after it is sung, whole 0.25 s, still at rest, at most 3 changes a second and none in the first 0.25 s, two units only at a handover, key colours at most 3 a second`, () => {
    for (const given of LOOKS) {
      const lines = demoSong();
      const p = planOf(lines, given, DEMO_REGION, manifestOf(DEMO_END, lines), fps);
      assert.equal(p.units.flatMap(u => u.words).length, lines.reduce((s, l) => s + (l.words?.length ?? 0), 0), 'every word is drawn');
      readingBars(p, fps, `demo ${JSON.stringify(given)}`, DEMO_END);
    }
  });

for (const given of LOOKS)
  test(`balloon-letters (${JSON.stringify(given)}): the fast cases at 30 fps keep every reading bar`, () => {
    for (const [name, lines] of Object.entries(SONGS)) {
      const end = lines[lines.length - 1].end + 4;
      const p = planOf(lines, given, REGION, manifestOf(end + 1));
      const shown = new Set(p.units.flatMap(u => u.words.map(w => w.sung)));
      for (const l of lines) for (const w of l.words ?? []) assert.ok(shown.has(w.start), `${name}: the word sung at ${w.start} is never drawn`);
      readingBars(p, 30, name, end);
    }
  });

test('balloon-letters: need tests: the bars above catch a unit drawn too late, a resting unit that moves, and a swap in the first 0.25 s', () => {
  const lines = run(4, 2, 0.4, 0.5);
  const p = planOf(lines);
  const late: StylePlan = { ...p, units: p.units.map((u, i) => (i === 1 ? { ...u, start: u.start + 0.3, whole: u.whole + 0.3 } : u)) };
  assert.throws(() => readingBars(late, 30, 'late', 6));
  const shaky: StylePlan = { ...p, o: { ...p.o, squash: 1 }, units: p.units.map(u => ({ ...u, letters: u.letters.map(l => ({ ...l })) })) };
  // the wobble at squash 1 is still inside the bar; a look that moves more is caught by the at-rest bar
  readingBars(shaky, 30, 'squash 1', 6);
  const moving = { ...p, units: p.units.map(u => ({ ...u, changes: [{ t: u.whole + 0.02, kind: 'squash' as const }] })) };
  assert.throws(() => readingBars(moving, 30, 'squash at landing', 6));
  const early = { ...p, units: p.units.map(u => ({ ...u, changes: [{ t: u.whole + 0.1, kind: 'swap' as const }] })) };
  assert.throws(() => readingBars(early, 30, 'early swap', 6));
});

// ---------------------------------------------------------------- the look

test('balloon-letters: the letters bounce in one after another (staggered, overshooting their size, each about 0.2 s of jelly at any frame rate), landed within 0.2 s; squash 0 lands them still', () => {
  const p = planOf([line('a', 'balloon', 2, 4, [2])]);
  const u = p.units[0];
  assert.ok(Math.abs(u.enter - ENTER) < 1e-9 && u.whole <= 2 + 0.2);
  // the same entrance in seconds at 24, 30 and 60 fps, never a number of frames
  for (const fps of [24, 60]) assert.ok(Math.abs(planOf([line('a', 'balloon', 2, 4, [2])], {}, REGION, manifestOf(), fps).units[0].enter - ENTER) < 1e-9, `${fps} fps`);
  const moving = Array.from({ length: 120 }, (_, i) => u.start + i / 240).filter(t => poseAt(p, t).some(d => d.letter === 0 && offRest(p, d) > REST));
  assert.ok(moving.length && moving.at(-1)! - moving[0] >= LETTER * 0.7, `the first letter moves for ${(moving.at(-1)! - moving[0]).toFixed(3)} s`);
  // the stagger is motion: every letter is drawn from the first frame, and the last one grows later than the first
  assert.equal(poseAt(p, u.start).length, u.letters.length, 'every letter is there on the first frame');
  const grown = (k: number) => Array.from({ length: 60 }, (_, i) => u.start + i / 240).find(t => poseAt(p, t).some(d => d.letter === k && Math.hypot(d.m[0], d.m[1]) >= 0.7))!;
  assert.ok(grown(6) > grown(0) + 0.05, 'the last letter bounces in later than the first');
  const peak = Math.max(...Array.from({ length: 60 }, (_, i) => u.start + (i * u.enter) / 60).flatMap(t => poseAt(p, t).map(d => Math.hypot(d.m[0], d.m[1]))));
  assert.ok(peak > 1.08 && peak < 1.3, `the overshoot peaks at ${peak.toFixed(2)}`);
  for (const d of poseAt(p, u.whole)) assert.ok(offRest(p, d) <= REST, 'landed at rest');
  // the idle wobble moves (a little) at the default, and not at all with squash 0
  const moves = (q: StylePlan) => {
    const u0 = q.units[0];
    const until = Math.min(u0.exit, ...u0.changes.map(c => c.t));
    return Math.max(...Array.from({ length: 60 }, (_, i) => u0.whole + (i / 60) * (until - u0.whole)).flatMap(t => poseAt(q, t).map(d => offRest(q, d))));
  };
  const wob = moves(p);
  assert.ok(wob > 0.003 && wob <= REST, `the wobble moves ${(wob * 100).toFixed(2)} %`);
  assert.equal(moves(planOf([line('a', 'balloon', 2, 4, [2])], { squash: 0 })), 0);
});

test('balloon-letters: a held word squashes on the beat once it has stood whole 0.25 s (or on a steady step with no beats), and changes surface with swap', () => {
  const held = [line('a', 'hold', 2, 4.4, [2])];
  const p = planOf(held);
  const u = p.units[0];
  const squashes = u.changes.filter(c => c.kind === 'squash');
  const swaps = u.changes.filter(c => c.kind === 'swap');
  assert.ok(squashes.length >= 1, 'a 2 s held word squashes');
  assert.ok(swaps.length >= 1, 'a 2 s held word changes surface');
  for (const c of u.changes) assert.ok(c.t >= u.whole + WHOLE - 1e-9, `a change at ${c.t.toFixed(2)} s is inside the first 0.25 s whole`);
  assert.ok(squashes[0].t < u.whole + 0.3 + 0.12 + 0.5, 'the first squash comes on the first beat after the 0.25 s whole');
  for (const c of squashes) assert.ok(BEATS.some(b => Math.abs(b.t - c.t) < 1e-9), `a squash at ${c.t.toFixed(2)} s is off the beat`);
  const squashed = poseAt(p, squashes[0].t + 0.06);
  assert.ok(squashed.some(d => offRest(p, d) > 0.04), 'the squash is plain to see');
  const noBeats = planOf(held, {}, REGION, manifestOf(60, [], []));
  assert.ok(noBeats.units[0].changes.some(c => c.kind === 'squash'), 'with no beats it squashes on a steady step');
  assert.equal(planOf(held, { squash: 0 }).units[0].changes.filter(c => c.kind === 'squash').length, 0);
  assert.equal(planOf(held, { swap: false }).units[0].changes.filter(c => c.kind === 'swap').length, 0);
  // the surface moves on gloss, chrome, pearl
  const mats = [...new Set(Array.from({ length: 80 }, (_, i) => 2 + i / 30).flatMap(t => poseAt(p, t).map(d => d.material)))];
  assert.ok(mats.length >= 2 && mats[0] === 'gloss' && mats[1] === 'chrome', `surfaces ${mats.join(', ')}`);
});

test('balloon-letters: the old word gives a short squash (no earlier than 0.1 s before its words are sung, over the room left) and pops out on the frame the next one starts, or falls apart into a gap, stretching as it drops', () => {
  const p = planOf([line('a', 'go now', 1, 1.6, [1, 1.6]), line('b', 'later', 4, 5, [4])]);
  const [a, b, c] = p.units;
  assert.ok(a.handover && a.gone <= b.start + 1e-9 && a.gone - a.exit >= 3 / 30 - 1e-9, `"GO" squashes from ${a.exit.toFixed(3)} to ${a.gone.toFixed(3)} s, the next at ${b.start.toFixed(3)} s`);
  const flat = poseAt(p, (a.exit + a.gone) / 2).filter(d => d.unit === a.id);
  assert.ok(flat.length && flat.every(d => stretchOf(d.m) >= 0.08), 'the leaving word is squashed flat');
  // with little room it still squashes, then pops on the frame the next one starts
  const ones = run(6, 1, 0.3, 0.3);
  const tight = plan({ lines: ones, region: REGION, options: optionsOf({}), manifest: manifestOf(), fps: 30, measure: STAND_IN_MEASURE }, ones.map((_, i) => [i, i]));
  const [x, y] = tight.units;
  // one word every 0.3 s: little room, so it starts to squash no earlier than 0.1 s before its word's end, stays to that
  // end, and is gone on the frame the next one starts
  assert.ok(x.handover && x.exit <= y.start && x.exit >= 1.3 - 0.1 - 1e-9 && x.gone >= 1.3 - 1e-9 && x.gone - y.start <= HANDOVER_FRAMES / 30 + 1e-9 && x.gone < y.whole, `exit ${x.exit.toFixed(3)}, gone ${x.gone.toFixed(3)}, next ${y.start.toFixed(3)}`);
  assert.ok(poseAt(tight, x.gone - 1 / 30).filter(d => d.unit === x.id).every(d => stretchOf(d.m) >= 0.08 && d.opacity >= 0.6), 'squashed, and still reading, in its last frame');
  // with room, the next starts the moment it is gone: the same number
  assert.ok(a.gone === b.start || !a.handover);
  assert.ok(!b.handover && b.gone - b.exit > 0.2, 'a word before a gap falls apart');
  assert.ok(poseAt(p, (b.exit + b.gone) / 2).some(d => stretchOf(d.m) >= 0.08), 'stretching as it falls');
  // falling: its letters drop
  const mid = (b.exit + b.gone) / 2;
  const ys = poseAt(p, mid).map(d => d.box.y);
  const rest = b.letters.map(l => l.y);
  assert.ok(ys.some((y, i) => y > rest[i] + 0.05 * b.size), 'the letters fall');
  assert.ok(!c || c.start > b.gone);
});

test('balloon-letters: one balloon colour a line from the palette, the key colour only on a marked word; no palette colour within 60° of the key colour', () => {
  const lines = [line('a', 'we run the thunder', 1, 3, [1, 1.5, 2, 2.5], 'we run the <b>thunder</b>'), line('b', 'and the night', 3.5, 5, [3.5, 4, 4.5])];
  const p = planOf(lines);
  const slots = new Set(p.units.filter(u => u.lineIds[0] === 'a').map(u => u.slot));
  assert.equal(slots.size, 1);
  assert.notEqual(p.units.find(u => u.lineIds[0] === 'b')!.slot, [...slots][0]);
  const keyed = p.units.find(u => u.words.some(w => w.key))!;
  const ds = poseAt(p, keyed.whole + 0.01).filter(d => d.unit === keyed.id);
  assert.deepEqual([...new Set(ds.filter(d => d.key).map(d => keyed.words[d.word].text))], ['THUNDER']);
  const own = coloursOf(trusted({}));
  const gaps = own.palette.map(c => hueGap(hueOf(parseColour(c)!), hueOf(parseColour(own.key)!)));
  assert.ok(Math.min(...gaps) >= KEY_HUE_GAP, `palette hues ${gaps.map(g => g.toFixed(0)).join(', ')}° from the key`);
  for (const hero of ['#ff4fa3', '#22d3c5', '#e03030', '#ffffff', '#3f9bff']) {
    const c = coloursOf(trusted({}), { word: '#ffffff', hero, accent: '#ff8800' });
    for (const col of c.palette) assert.ok(hueGap(hueOf(parseColour(col)!), hueOf(parseColour(c.key)!)) >= KEY_HUE_GAP || hueOf(parseColour(c.key)!) === 0 && hero === '#ffffff', `hero ${hero}: ${col}`);
    assert.ok(c.palette.length >= 1);
  }
  // one colour given: every balloon is that colour; a colour near the key is not used
  assert.deepEqual(coloursOf(trusted({ gloss: '#8f6bff' })).palette, ['#8f6bff']);
  assert.notDeepEqual(coloursOf(trusted({ gloss: '#ffb020' })).palette, ['#ffb020']);
  assert.equal(coloursOf(trusted({})).key, OWN_KEY);
});

test('balloon-letters: the key colour arrives at most 3 times a second even when every word is marked', () => {
  const marked = run(20, 2, 0.15, 0.15).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text.split(' ')[0]}</b> ${l.text.split(' ')[1]}` } }));
  const p = planOf(marked);
  const arrivals = p.units.filter(u => u.keyColour).map(u => u.start);
  assert.ok(arrivals.length > 0 && within(arrivals, KEY_ARRIVALS));
  // units joined to stand whole 0.25 s seldom come faster than 3 a second; cut into one word a unit every 0.26 s, the
  // cap is what keeps the colour from flashing (need test)
  const fast = run(20, 1, 0.26, 0.26).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text}</b>` } }));
  const q = plan({ lines: fast, region: REGION, options: optionsOf({}), manifest: manifestOf(), fps: 30, measure: STAND_IN_MEASURE }, fast.map((_, i) => [i, i]));
  assert.ok(within(q.units.filter(u => u.keyColour).map(u => u.start), KEY_ARRIVALS));
  assert.ok(q.units.some(u => !u.keyColour), 'some marked units give up their colour');
});

test('balloon-letters: contrast: every surface keeps a part at 3:1 or more against black, mid grey and white (the body on a dark picture, the rim on a light one)', () => {
  const grounds = { black: [0, 0, 0], grey: [128, 128, 128], white: [255, 255, 255] } as Record<string, [number, number, number]>;
  const rows: string[] = [];
  for (const colour of [...PALETTE, OWN_KEY])
    for (const material of ['gloss', 'chrome', 'pearl'] as const) {
      const paint = paintOf(material, colour, colour === OWN_KEY);
      const mid = parseColour(midOf(material, colour, colour === OWN_KEY))!;
      const rim = parseColour(paint.rim)!;
      const line_ = Object.entries(grounds).map(([name, g]) => {
        const best = Math.max(contrast(mid, g), contrast(rim, g));
        assert.ok(best >= 3, `${material} ${colour} on ${name}: ${best.toFixed(2)}`);
        return `${name} body ${contrast(mid, g).toFixed(1)} rim ${contrast(rim, g).toFixed(1)}`;
      });
      rows.push(`${material} ${colour}: ${line_.join('; ')}`);
    }
  assert.equal(rimOf('#ff4fa3').length, 7);
  console.log(rows.join('\n'));
});

// ---------------------------------------------------------------- layout, size and the region

test('balloon-letters: every letter stays inside the region and keeps the size floor, over the demo song, in the demo region, 300 × 200 and 500 × 300, in every look', () => {
  const regions: Region[] = [DEMO_REGION, { x: 810, y: 440, width: 300, height: 200 }, { x: 100, y: 100, width: 500, height: 300 }];
  const lines = demoSong();
  for (const region of regions)
    for (const given of LOOKS) {
      const p = planOf(lines, given, region, manifestOf(DEMO_END, lines));
      const floor = FLOOR * Math.min(region.width, region.height);
      for (let k = 0; k < DEMO_END * 30; k += 1)
        for (const d of poseAt(p, k / 30)) {
          const b = d.box;
          assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${JSON.stringify(given)} ${JSON.stringify(region)}: "${d.text}" outside at ${(k / 30).toFixed(2)} s`);
          assert.ok(d.size >= floor - 1e-6, `${JSON.stringify(given)}: "${d.text}" ${d.size.toFixed(1)} px under the floor`);
        }
    }
});

test('balloon-letters: sizes on the demo song (a share of the region\'s shorter side), units a second on the verse, and the busiest frame', () => {
  const lines = demoSong();
  const out: string[] = [];
  for (const region of [DEMO_REGION, { x: 0, y: 0, width: 300, height: 200 }, { x: 0, y: 0, width: 500, height: 300 }] as Region[]) {
    const p = planOf(lines, {}, region, manifestOf(DEMO_END, lines));
    const short = Math.min(region.width, region.height);
    const sizes = p.units.map(u => u.size / short).sort((a, b) => a - b);
    out.push(`${region.width} × ${region.height}: size ${(sizes[sizes.length >> 1] * 100).toFixed(1)} % median, ${(sizes[0] * 100).toFixed(1)} % least`);
  }
  const p = planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines));
  const verse = p.units.filter(u => u.start >= 15.6 && u.start < 47.56);
  const counts = [1, 2, 3, 4].map(n => p.units.filter(u => u.words.length === n).length);
  let most = 0;
  for (let k = 0; k < DEMO_END * 30; k++) most = Math.max(most, poseAt(p, k / 30).length);
  const swaps = p.units.filter(u => u.changes.some(c => c.kind === 'swap')).length;
  const squashes = p.units.filter(u => u.changes.some(c => c.kind === 'squash')).length;
  out.push(`verse 1: ${(verse.length / (47.56 - 15.6)).toFixed(2)} units a second; units of 1-4 words: ${counts.join(', ')}; busiest frame ${most} letters (${most * 3} elements); ${swaps} of ${p.units.length} units change surface, ${squashes} squash`);
  console.log(out.join('\n'));
  assert.ok(most <= 60);
});

test('balloon-letters: edge cases: one letter, a 14-letter word that fits the width, a 2 s held word, no word times, a 300 × 200 region, Telugu and Japanese, a part of one line', () => {
  const small: Region = { x: 0, y: 0, width: 300, height: 200 };
  for (const region of [REGION, small]) {
    const p = planOf([line('a', 'I', 1, 1.8, [1]), line('b', 'Thousand-Years', 2, 4, [2]), line('c', 'hold', 5, 7.2, [5])], {}, region);
    const long = p.units.find(u => u.lineIds[0] === 'b')!;
    for (const d of poseAt(p, long.whole + 0.1)) assert.ok(d.box.x >= region.x && d.box.x + d.box.w <= region.x + region.width, `"${d.text}" leaves the width`);
    assert.equal(poseAt(p, long.whole + 0.1).map(d => d.text).join(''), 'THOUSAND-YEARS');
    assert.ok(long.size >= FLOOR * Math.min(region.width, region.height));
    assert.equal(poseAt(p, p.units[0].whole + 0.05).map(d => d.text).join(''), 'I');
    const held = p.units.find(u => u.lineIds[0] === 'c')!;
    assert.ok(held.exit - held.whole >= 0.8, 'a held word holds');
  }
  const none = planOf([line('a', 'every window holds a spark', 1, 4)]);
  assert.equal(none.units.flatMap(u => u.words.map(w => w.text)).join(' '), 'EVERY WINDOW HOLDS A SPARK');
  const scripts = planOf([line('t', 'మనసు 心の中 love', 1, 4, [1, 2, 3])]);
  const drawn = [1.5, 2.5, 3.5].flatMap(t => poseAt(scripts, t).map(d => d.text)).join('');
  for (const ch of 'మనసు心の中LOVE') assert.ok(drawn.includes(ch), `"${ch}" is not drawn`);
  // a Telugu cluster is never split between two letters
  const te = poseAt(scripts, 1.5).map(d => d.text);
  assert.deepEqual(te, [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment('మనసు')].map(s => s.segment));
  const one = splitByScore([{ ...line('v', 'just one line', 1, 2.5, [1, 1.5, 2]), metadata: { section: 'verse' } }] as LyricLine[], [], { default: 'balloon-letters' } as never, ['balloon-letters']);
  assert.ok(planOf(one[0].lines).units.length >= 1);
});

test("balloon-letters: a part's last unit is gone before the next line of another part (manifest.lyrics), less 0.2 s and a frame, checked with splitByScore", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + MARGIN;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'balloon-letters', chorus: 'other' } as never, ['balloon-letters', 'other']);
      const mine = parts.find(x => x.id === 'balloon-letters')!;
      const p = planOf(mine.lines, given, REGION, manifestOf(20, lines));
      const last = p.units.filter(u => u.lineIds.includes('v1')).at(-1)!;
      const bound = chorus - MARGIN - 1 / 30;
      const { stats } = sweep(p, 30, 0, 20);
      const s = stats.get(last.id)!;
      // gone by the bound, unless it would then not stand whole its 0.25 s (then it goes as soon as it has)
      assert.ok(last.gone <= bound + 1e-6 || last.gone <= s.firstWhole + WHOLE + 2 / 30 + 1e-6, `room ${room} ${JSON.stringify(given)}: drawn until ${last.gone.toFixed(2)} s, past the bound ${bound.toFixed(2)}`);
      if (room >= 0.5) assert.ok(last.gone <= bound + 1e-6, `room ${room}: past the bound`);
      assert.ok(s.wholeFrames / 30 >= WHOLE - 1e-6, `room ${room} ${JSON.stringify(given)}: whole for ${s.wholeFrames} frames`);
      for (let t = chorus; t < chorus + 1.2; t += 1 / 30) assert.deepEqual(boxesAt(p, t), [], `drawn at ${t.toFixed(2)} s, over the other part's line`);
      // with an empty manifest.lyrics it keeps the unbounded behaviour
      const free = planOf(mine.lines, given, REGION, manifestOf(20));
      assert.ok(free.units.filter(u => u.lineIds.includes('v1')).at(-1)!.gone > bound);
    }
});

test('balloon-letters: an option of the wrong kind draws the default look; the options give different plans; nothing is drawn after the song ends', () => {
  assert.deepEqual(trusted({ face: 'Comic', gloss: 'not a colour', material: 'fur', squash: 9, swap: 'yes' }), DEFAULTS);
  const lines = [line('a', 'still here', 1, 3, [1, 1.5])];
  assert.deepEqual(boxesAt(planOf(lines, { material: 'fur' }), 2.5), boxesAt(planOf(lines), 2.5));
  const held = [line('a', 'hold', 2, 4.4, [2])];
  const sig = (o: unknown) => JSON.stringify(planOf(held, o).units.map(u => [u.material, u.changes]));
  assert.notEqual(sig({ material: 'chrome' }), sig({}));
  assert.notEqual(sig({ swap: false }), sig({}));
  assert.notEqual(sig({ squash: 0 }), sig({}));
  const p = planOf([line('z', 'the end', 9.5, 9.9, [9.5, 9.7])], {}, REGION, manifestOf(10));
  assert.deepEqual(boxesAt(p, 10 - 1 / 30), []);
});

// ---------------------------------------------------------------- the style shows at song pace (fix round 1)

test('balloon-letters: figures: surface and squash or stretch shown, by section, on the demo at 24, 30 and 60 fps', () => {
  const lines = demoSong();
  const rows: string[] = [];
  for (const fps of [24, 30, 60]) {
    const f = showing(planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), fps), fps);
    rows.push(`${fps} fps: ` + Object.entries(f).map(([n, v]) => `${n} ${v.units} units, not gloss ${(v.surface * 100).toFixed(0)} %, squash or stretch ${(v.motion * 100).toFixed(0)} %`).join('; '));
    for (const [n, v] of Object.entries(f)) {
      assert.ok(v.surface >= 1 / 3, `${fps} fps ${n}: only ${(v.surface * 100).toFixed(0)} % of units land in a surface other than gloss`);
      assert.ok(v.motion >= 0.8, `${fps} fps ${n}: only ${(v.motion * 100).toFixed(0)} % of units show a squash or stretch`);
    }
  }
  console.log(rows.join('\n'));
});

test('balloon-letters: need tests: the figures catch a song all in gloss, and a 4-frame pop with a 2-frame shrink (the fix base) at 24 fps', () => {
  const lines = demoSong();
  const p = planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), 24);
  assert.ok(Object.values(showing({ ...p, units: p.units.map(u => ({ ...u, material: 'gloss' as const })) }, 24)).every(v => v.surface === 0));
  assert.ok(Object.values(showing(planOf(lines, { swap: false }, DEMO_REGION, manifestOf(DEMO_END, lines), 24), 24)).every(v => v.surface === 0), 'swap off keeps the chosen material');
  // the fix base's entrance (at most 4 frames) and its exits (gone at the next one's start, with no squash)
  const pop = 4 / 24;
  const base = { ...p, units: p.units.map(u => ({ ...u, enter: Math.min(u.enter, pop), whole: u.start + Math.min(u.enter, pop), exit: u.handover ? u.gone : u.exit, changes: [] })) };
  assert.ok(Object.values(showing(base, 24)).some(v => v.motion < 0.8), JSON.stringify(showing(base, 24)));
});

/** Every word of every line is in the plan, in the order sung. */
const everyWord = (p: StylePlan, lines: LyricLine[], name: string) => {
  const planned = p.units.flatMap(u => u.words.map(w => w.sung)).sort((a, b) => a - b);
  const sung = lines.flatMap(l => (l.words ?? []).map(w => w.start)).sort((a, b) => a - b);
  assert.deepEqual(planned, sung, `${name}: words drawn ${planned.join(', ')}, sung ${sung.join(', ')}`);
};

test('balloon-letters: no word is dropped when lines overlap (a duet, an ad-lib): every word of both lines is drawn in the order sung and keeps every reading bar', () => {
  const cases: Record<string, LyricLine[]> = {
    'a duet': [line('a', 'we were running far', 1, 4, [1, 2, 3, 3.5]), line('b', 'say it again', 2.5, 4.6, [2.5, 3.2, 3.9])],
    'an ad-lib': [line('a', 'hold the line for me', 1, 3.6, [1, 1.5, 2, 2.5, 3]), line('b', 'hey', 1.8, 2.05, [1.8])],
    // six lines of four words 0.45 s apart, each starting 1 s after the last (their words interleave)
    'overlapping lines': Array.from({ length: 6 }, (_, i) => line(`o${i}`, ['sky', 'falls', 'down', 'now'].join(' '), 1 + i, 1 + i + 1.8, [0, 1, 2, 3].map(k => 1 + i + 0.45 * k))),
  };
  for (const fps of [24, 30, 60])
    for (const given of LOOKS)
      for (const [name, lines] of Object.entries(cases)) {
        const p = planOf(lines, given, REGION, manifestOf(20), fps);
        everyWord(p, lines, name);
        readingBars(p, fps, `${name} ${JSON.stringify(given)}`, 12);
      }
  const duet = planOf(cases['a duet']);
  assert.ok(duet.units.flatMap(u => u.words.map(w => w.text)).includes('RUNNING') && duet.units.flatMap(u => u.words.map(w => w.text)).includes('FAR'));
  // need test: a plan that leaves a word out fails the check
  assert.throws(() => everyWord({ ...duet, units: duet.units.slice(1) }, cases['a duet'], 'a word left out'));
});

/** The unit holding the word sung at `sung` is drawn, whole, on every frame from when it lands until `until`. */
const heldThrough = (p: StylePlan, sung: number, until: number, fps: number) => {
  const u = p.units.find(x => x.words.some(w => Math.abs(w.sung - sung) < 1e-9))!;
  for (let t = Math.ceil(u.whole * fps) / fps; t < until - 1e-9; t += 1 / fps) {
    const ds = poseAt(p, t).filter(d => d.unit === u.id);
    assert.ok(ds.length === u.letters.length && ds.every(d => d.opacity >= 0.9), `the word sung at ${sung} s is not whole at ${t.toFixed(2)} s, still sung until ${until} s`);
  }
};

test('balloon-letters: a held word stays while it is sung however long (the demo\'s last line, an 8 s note), squashing and changing surface within the caps', () => {
  const lines = demoSong();
  for (const fps of [24, 30, 60]) {
    const p = planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), fps);
    heldThrough(p, 192.48, 198.53, fps);
    const note = planOf([line('a', 'forever', 2, 10, [2])], {}, REGION, manifestOf(20), fps);
    heldThrough(note, 2, 10, fps);
    readingBars(note, fps, 'an 8 s note', 14);
    assert.ok(note.units[0].changes.some(c => c.kind === 'squash') && note.units[0].changes.some(c => c.kind === 'swap'));
  }
  // need test: a hold cut at 2.5 s (the fix base's cap) fails the check
  const note = planOf([line('a', 'forever', 2, 10, [2])]);
  const cut = { ...note, units: note.units.map(u => ({ ...u, exit: u.whole + 2.5, gone: u.whole + 2.8 })) };
  assert.throws(() => heldThrough(cut, 2, 10, 30));
});

// ---------------------------------------------------------------- a sung word stays, and the screen is never empty while a line is sung (fix round 2)

/** A unit is readable on a frame when every letter is drawn at 0.6 strength or more, at 0.7 of its size or more, and
 * squashed or stretched by at most 35 %. */
const readableAt = (p: StylePlan, t: number): Set<string> => {
  const by = new Map<string, Drawn[]>();
  for (const d of poseAt(p, t)) by.set(d.unit, [...(by.get(d.unit) ?? []), d]);
  const out = new Set<string>();
  for (const [id, ds] of by) {
    const u = p.units.find(x => x.id === id)!;
    if (ds.length === u.letters.length && ds.every(d => d.opacity >= 0.6 && Math.sqrt(Math.abs(d.m[0] * d.m[3] - d.m[1] * d.m[2])) >= 0.7 && stretchOf(d.m) <= 0.35)) out.add(id);
  }
  return out;
};
/** On the frames inside a sung word (any line's): how many have nothing drawn, how many no readable unit; how many units
 * start to leave more than 0.1 s before their latest word's end, and how many show their exit (2 or more drawn frames
 * after the exit starts, squashed, stretched or fading). */
const sungFigures = (p: StylePlan, lines: LyricLine[], fps: number, to: number) => {
  const words = lines.flatMap(l => (l.words ?? []).map(w => [w.start, w.end] as [number, number]));
  let sung = 0;
  let blank = 0;
  let unread = 0;
  const blanks: number[] = [];
  const exitFrames = new Map<string, number>();
  for (let k = 0; k / fps < to; k++) {
    const t = k / fps;
    const ds = poseAt(p, t);
    for (const u of p.units) if (t >= u.exit - 1e-9 && ds.some(d => d.unit === u.id && (stretchOf(d.m) >= 0.08 || d.opacity < 0.9))) exitFrames.set(u.id, (exitFrames.get(u.id) ?? 0) + 1);
    if (!words.some(([a, b]) => t >= a && t < b)) continue;
    sung++;
    if (!ds.length) {
      blank++;
      blanks.push(t);
    } else if (!readableAt(p, t).size) unread++;
  }
  const latest = (u: Unit) => Math.max(...u.words.map(w => words.find(([a]) => Math.abs(a - w.sung) < 1e-9)?.[1] ?? w.sung));
  const early = p.units.filter(u => u.exit < latest(u) - 0.1 - 1e-6).length;
  const shown = p.units.filter(u => (exitFrames.get(u.id) ?? 0) >= 2).length;
  return { sung, blank, blanks, unread: (unread + blank) / sung, early, shown: shown / p.units.length, units: p.units.length };
};

test('balloon-letters: the whole demo at 24, 30 and 60 fps in every look: no blank frame inside a sung word, no unit starts to leave over 0.1 s before its words are sung, a readable unit on over 91 % of sung frames (figures for the default)', () => {
  const lines = demoSong();
  const rows: string[] = [];
  for (const fps of [24, 30, 60])
    for (const given of LOOKS) {
      // the song's last 1.5 frames are left empty on purpose (nothing is drawn on the last frame)
      const f = sungFigures(planOf(lines, given, DEMO_REGION, manifestOf(DEMO_END, lines), fps), lines, fps, DEMO_END - 1.5 / fps);
      const name = `${fps} fps ${JSON.stringify(given)}`;
      assert.equal(f.blank, 0, `${name}: nothing drawn at ${f.blanks.map(t => t.toFixed(2)).join(', ')} s, inside a sung word`);
      assert.equal(f.early, 0, `${name}: ${f.early} units start to leave over 0.1 s early`);
      // under 9 % at the default; a strong squash (1) jiggles past readable a little longer as the letters land
      assert.ok(f.unread < (Object.keys(given).length ? 0.12 : 0.09), `${name}: no readable unit on ${(f.unread * 100).toFixed(1)} % of sung frames`);
      if (Object.keys(given).length === 0) rows.push(`${fps} fps: ${f.blank} blank sung frames; no readable unit on ${(f.unread * 100).toFixed(1)} % of ${f.sung} sung frames; ${f.early} of ${f.units} units start leaving over 0.1 s early; ${(f.shown * 100).toFixed(0)} % show their exit`);
    }
  console.log(rows.join('\n'));
});

test('balloon-letters: need tests: the figures catch a handover that falls between frames, an exit 0.2 s early, and a 4-frame cross-fade gap', () => {
  const lines = demoSong();
  const p = planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), 30);
  // the next unit starting half a frame after the old one is gone (the fix base's arithmetic put a frame between them)
  const gones = new Set(p.units.map(u => u.gone));
  const between = { ...p, units: p.units.map(u => (gones.has(u.start) ? { ...u, start: u.start + 0.5 / 30 } : u)) };
  assert.ok(sungFigures(between, lines, 30, DEMO_END - 0.05).blank > 0);
  const early = { ...p, units: p.units.map(u => (u.handover ? { ...u, exit: u.exit - 0.2 } : u)) };
  assert.ok(sungFigures(early, lines, 30, DEMO_END - 0.05).early > 0);
  const gap = { ...p, units: p.units.map(u => (u.handover ? { ...u, gone: Math.max(u.exit + 1 / 30, u.gone - 4 / 30) } : u)) };
  const f = sungFigures(gap, lines, 30, DEMO_END - 0.05);
  assert.ok(f.blank > 0 || f.unread >= 0.09);
});

test('balloon-letters: a word sung over a held word joins the screen in its own row: the held word stays whole to its end, the other voice reads within 0.2 s, nothing blank (an ad-lib, a long note, two voices, a duet over the demo\'s last note) at 24, 30 and 60 fps', () => {
  const cases: [string, LyricLine[], number, number][] = [
    ['an ad-lib over a held word', [line('a', 'hold it forever now', 1, 6.3, [1, 5, 5.4, 5.8]), line('b', 'hey', 2, 2.4, [2])], 1, 5],
    ['a short word over a long note', [line('a', 'love me', 1.5, 8, [1.5, 2]), line('b', 'ooh', 4, 4.4, [4])], 2, 8],
    ['two voices', [line('a', 'into the light', 4, 8.6, [4, 5, 8]), line('b', 'we rise again and again', 5.5, 8.2, [5.5, 6.2, 6.9, 7.3, 7.7])], 5, 8],
  ];
  const demo = demoSong();
  cases.push(['a duet over the demo\'s last note', [...demo, line('d', 'ooh yeah', 194, 196.5, [194, 195.5])], 192.48, 198.53]);
  for (const fps of [24, 30, 60])
    for (const [name, lines, held, until] of cases) {
      const end = Math.max(...lines.map(l => l.end)) + 2;
      const region = name.includes('demo') ? DEMO_REGION : REGION;
      const p = planOf(lines, {}, region, manifestOf(end + 1, lines), fps);
      everyWord(p, lines, name);
      // whole and still to 0.1 s before its end, then its squash reads (every letter drawn, opacity, scale and stretch in bounds) to the end
      heldThrough(p, held, until - 0.1, fps);
      const hu = p.units.find(x => x.words.some(w => Math.abs(w.sung - held) < 1e-9))!;
      for (let t = Math.ceil((until - 0.1) * fps) / fps; t < until - 1e-9; t += 1 / fps) assert.ok(readableAt(p, t).has(hu.id), `${name} at ${fps} fps: the held word unreadable at ${t.toFixed(3)} s`);
      readingBars(p, fps, `${name}`, end);
      const f = sungFigures(p, lines, fps, end);
      assert.equal(f.blank, 0, `${name} at ${fps} fps: nothing drawn at ${f.blanks.map(t => t.toFixed(2)).join(', ')} s`);
      // the other voice's row: at or above the size floor, clear of the held word's letters while both stand
      const floor = FLOOR * Math.min(region.width, region.height);
      for (const o of p.units.filter(u => u.over)) {
        assert.ok(o.size >= floor - 1e-6, `${name}: "${texts(o)}" under the floor`);
        const t = o.whole + 0.05;
        const ds = poseAt(p, t);
        const mine = ds.filter(d => d.unit === o.id).map(d => d.box);
        const others = ds.filter(d => d.unit !== o.id && !p.units.find(u => u.id === d.unit)!.over).map(d => d.box);
        for (const a of mine) for (const b of others) assert.ok(a.y >= b.y + b.h - 1 || b.y >= a.y + a.h - 1 || a.x >= b.x + b.w || b.x >= a.x + a.w, `${name}: "${texts(o)}" covers the held word at ${t.toFixed(2)} s`);
      }
      assert.ok(p.units.some(u => u.over), `${name}: the other voice takes a row of its own`);
    }
  // need test: the held word handed over at the other voice's word (the fix base) fails the check
  const [, lines, held, until] = cases[0];
  const p = planOf(lines);
  const cutShort = { ...p, units: p.units.map(u => (u.words.some(w => w.sung === held) ? { ...u, exit: 1.88, gone: 1.95 } : u)) };
  assert.throws(() => heldThrough(cutShort, held, until - 0.1, 30));
});

test('balloon-letters: on the whole demo at 24, 30 and 60 fps, every unit is drawn whole on every frame from its landing to its last word\'s end (no unit handed over while a word in it is sung)', () => {
  const lines = demoSong();
  const ends = new Map(lines.flatMap(l => (l.words ?? []).map(w => [w.start, w.end] as const)));
  const missing = (p: StylePlan, fps: number) => {
    const out: string[] = [];
    for (const u of p.units) {
      const last = Math.max(...u.words.map(w => ends.get(w.sung) ?? w.sung));
      for (let t = Math.ceil(u.whole * fps - 1e-6) / fps; t < Math.min(last, DEMO_END - 1.5 / fps) - 1e-9; t += 1 / fps)
        if (poseAt(p, t).filter(d => d.unit === u.id).length !== u.letters.length) { out.push(`${u.id} at ${t.toFixed(3)} s (sung to ${last})`); break; }
    }
    return out;
  };
  for (const fps of [24, 30, 60]) {
    const p = planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), fps);
    const m = missing(p, fps);
    assert.equal(m.length, 0, `${fps} fps: ${m.slice(0, 5).join('; ')}`);
  }
  // need test: units gone 0.1 s before their last word's end (the fix base's handover) are caught
  const p = planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), 30);
  const early = { ...p, units: p.units.map(u => (u.handover ? { ...u, gone: Math.max(u.whole + 1 / 30, Math.max(...u.words.map(w => ends.get(w.sung) ?? w.sung)) - 0.1) } : u)) };
  assert.ok(missing(early, 30).length > 0);
});

// ---------------------------------------------------------------- one unit at a time, and the part bound under any split (fix round 3)

/** Frames (k / fps, to `to`) on which two units of one run are drawn (a row over a held word is part of its screen). */
const sharedFrames = (p: StylePlan, fps: number, to: number) => {
  const out: number[] = [];
  for (let k = 0; k / fps < to; k++) {
    const ids = new Set(poseAt(p, k / fps).map(d => d.unit));
    const runs = [...ids].map(id => p.units.find(u => u.id === id)!.over);
    if (runs.filter(o => !o).length > 1 || runs.filter(o => o).length > 1) out.push(k / fps);
  }
  return out;
};

test('balloon-letters: two units never share a frame (the old one is gone on the frame the next one starts), and no sung frame is blank: the whole demo and the overlapping voices at 24, 30 and 60 fps', () => {
  const lines = demoSong();
  for (const fps of [24, 30, 60]) {
    const p = planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), fps);
    const s = sharedFrames(p, fps, DEMO_END);
    assert.equal(s.length, 0, `${fps} fps: two units drawn at ${s.slice(0, 5).map(t => t.toFixed(3)).join(', ')} s`);
    assert.equal(sungFigures(p, lines, fps, DEMO_END - 1.5 / fps).blank, 0);
    for (const u of p.units) {
      const next = p.units.find(x => x.over === u.over && x.start >= u.start && x !== u && x.start < u.gone + 1e-9);
      if (next && u.handover) assert.ok(u.gone <= next.start + 1e-9, `${fps} fps: "${texts(u)}" gone ${u.gone.toFixed(3)}, next at ${next.start.toFixed(3)}`);
    }
  }
  const voices: LyricLine[][] = [
    [line('a', 'hold it forever now', 1, 6.3, [1, 5, 5.4, 5.8]), line('b', 'hey', 2, 2.4, [2])],
    [line('a', 'love me', 1.5, 8, [1.5, 2]), line('b', 'ooh', 4, 4.4, [4])],
    [line('a', 'into the light', 4, 8.6, [4, 5, 8]), line('b', 'we rise again and again', 5.5, 8.2, [5.5, 6.2, 6.9, 7.3, 7.7])],
    [line('a', 'we were running far', 1, 4, [1, 2, 3, 3.5]), line('b', 'say it again', 2.5, 4.6, [2.5, 3.2, 3.9])],
  ];
  for (const fps of [24, 30, 60])
    for (const v of voices) {
      const p = planOf(v, {}, REGION, manifestOf(12, v), fps);
      const s = sharedFrames(p, fps, 12);
      assert.equal(s.length, 0, `${texts(p.units[0])} at ${fps} fps: two units drawn at ${s.slice(0, 5).map(t => t.toFixed(3)).join(', ')} s`);
      assert.equal(sungFigures(p, v, fps, 10).blank, 0);
    }
  // need test: the old unit kept 2 frames into the next one (the fix base's handover) is caught
  const p = planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), 30);
  const late = { ...p, units: p.units.map(u => (u.handover ? { ...u, gone: u.gone + 2 / 30 } : u)) };
  assert.ok(sharedFrames(late, 30, DEMO_END).length > 0);
});

/** The demo song split into two parts, the lines alternating every `every` lines; this style draws the even groups
 * (`half` 1: the odd ones). */
const splitDemo = (every: number, half = 0) => {
  const all = demoSong().map((l, i) => ((Math.floor(i / every) + half) % 2 ? { ...l, metadata: { ...l.metadata, type: 'other' } } : l)) as LyricLine[];
  const parts = splitByScore(all, [], { default: 'balloon-letters' } as never, ['balloon-letters', 'other']);
  return { all, mine: parts.find(x => x.id === 'balloon-letters')!.lines };
};
/** Under a split: the units drawn past the next other part's line less 0.2 s and a frame (by how much), the frames on
 * which they are still drawn while that line is sung, and the own words not drawn. */
const partFigures = (p: StylePlan, all: LyricLine[], mine: LyricLine[], fps: number) => {
  const own = new Set(mine.map(l => l.id));
  const others = all.filter(l => !own.has(l.id));
  const over: string[] = [];
  let worst = 0;
  for (const u of p.units) {
    const first = Math.min(...u.words.map(w => w.sung));
    const other = others.find(l => l.start > first + 1e-6);
    if (!other) continue;
    const bound = other.start - MARGIN - 1 / fps;
    const last = (Math.ceil(u.gone * fps - 1e-6) - 1) / fps;
    if (last > bound + 1e-6) {
      over.push(`"${texts(u)}" to ${last.toFixed(3)} s, bound ${bound.toFixed(3)} s`);
      worst = Math.max(worst, last - bound);
    }
  }
  // frames on which a unit sung before another part's line is still drawn while that line is sung
  let during = 0;
  for (const u of p.units) {
    const first = Math.min(...u.words.map(w => w.sung));
    const other = others.find(l => l.start > first + 1e-6);
    if (!other) continue;
    for (let t = Math.ceil(other.start * fps - 1e-6) / fps; t < other.end; t += 1 / fps) if (poseAt(p, t).some(d => d.unit === u.id)) during++;
  }
  const drawn = new Set(p.units.flatMap(u => u.words.map(w => w.sung)));
  const dropped = mine.flatMap(l => (l.words ?? []).filter(w => !drawn.has(w.start)).map(w => `${w.text}@${w.start}`));
  // the time caps, on drawn frames: units first drawn over 0.2 s after their first word (or over 0.2 s before it), words
  // first readable (their unit whole: every letter at 0.9 strength and at rest) over 0.2 s after they are sung, words
  // drawn over 0.4 s before they are sung (so none is readable that early either); and the units whole under 0.25 s,
  // with those of them that do not end on the last frame the bound allows (short for another reason than the bound)
  const { stats } = sweep(p, fps);
  const lateDrawn: string[] = [];
  const lateRead: string[] = [];
  const early: string[] = [];
  const short: string[] = [];
  const shortFree: string[] = [];
  for (const u of p.units) {
    const s = stats.get(u.id);
    const name = `"${texts(u)}" sung at ${u.words[0].sung} s`;
    if (!s) {
      lateDrawn.push(`${name} never drawn`);
      continue;
    }
    if (s.first - u.words[0].sung > 0.2 + 1e-6 || s.first - u.words[0].sung < -0.2 - 1e-6) lateDrawn.push(`${name} first drawn at ${s.first.toFixed(3)} s`);
    for (const w of u.words) {
      if (s.firstWhole - w.sung > 0.2 + 1e-6) lateRead.push(`"${w.text}" sung at ${w.sung} s, readable at ${s.firstWhole.toFixed(3)} s`);
      if (w.sung - s.first > 0.4 + 1e-6) early.push(`"${w.text}" sung at ${w.sung} s, drawn at ${s.first.toFixed(3)} s`);
    }
    if (s.wholeFrames / fps < WHOLE - 1e-6) {
      const other = others.find(l => l.start > Math.min(...u.words.map(w => w.sung)) + 1e-6);
      const last = (Math.ceil(u.gone * fps - 1e-6) - 1) / fps;
      short.push(`${name} whole ${s.wholeFrames} frames`);
      if (!other || last + 1 / fps <= other.start - MARGIN - 1 / fps + 1e-6) shortFree.push(`${name} whole ${s.wholeFrames} frames, last drawn at ${last.toFixed(3)} s`);
    }
  }
  return { over, worst, during, dropped, lateDrawn, lateRead, early, short, shortFree, most: Math.max(...p.units.map(u => u.words.length)) };
};

test('balloon-letters: under a part split (the demo, alternating every 1, 2 and 3 lines, either half) at 24, 30 and 60 fps, no unit is drawn past the other part\'s next line less 0.2 s and a frame, none while that line is sung, no own word is lost, and every word keeps both time caps: no unit first drawn over 0.2 s after its first word, no word first readable over 0.2 s after it is sung, none drawn over 0.4 s before it is sung; a unit is whole under 0.25 s only where the bound ends it', () => {
  const rows: string[] = [];
  const bad: number[] = [];
  for (const half of [0, 1])
    for (const every of [1, 2, 3])
      for (const fps of [24, 30, 60]) {
        const { all, mine } = splitDemo(every, half);
        const p = planOf(mine, {}, DEMO_REGION, manifestOf(DEMO_END, all), fps);
        const f = partFigures(p, all, mine, fps);
        rows.push(
          `every ${every}${half ? ', the other half,' : ''} at ${fps} fps: ${f.over.length} units past the bound, ${f.during} frames drawn over the other part, ${f.dropped.length} own words dropped${f.dropped.length ? ` (${f.dropped.join(', ')})` : ''}; ` +
            `${f.lateDrawn.length} units first drawn over 0.2 s from their first word, ${f.lateRead.length} words readable over 0.2 s late, ${f.early.length} words drawn over 0.4 s early; ` +
            `${f.short.length} of ${p.units.length} units whole under 0.25 s (${f.shortFree.length} not ended by the bound), the largest unit ${f.most} words`,
        );
        for (const list of [f.over, f.lateDrawn, f.lateRead, f.early, f.shortFree]) if (list.length) rows.push(`  ${list.slice(0, 4).join('; ')}`);
        bad.push(f.over.length + f.during + f.dropped.length + f.lateDrawn.length + f.lateRead.length + f.early.length + f.shortFree.length + (f.most > 4 ? 1 : 0));
      }
  console.log(rows.join('\n'));
  // (a unit of over 4 words counts too: no unit takes a fifth word)
  assert.ok(bad.every(b => b === 0), rows.join('\n'));
  // need test: a unit's gone pulled out to the next own unit's start (the fix base's stale handover) is caught
  const { all, mine } = splitDemo(1);
  const p = planOf(mine, {}, DEMO_REGION, manifestOf(DEMO_END, all), 24);
  const stale = { ...p, units: p.units.map((u, i) => (p.units[i + 1] ? { ...u, gone: Math.max(u.gone, p.units[i + 1].start) } : u)) };
  assert.ok(partFigures(stale, all, mine, 24).over.length > 0);
  // need test: the fix base's join is caught. There a last word with no room before the bound joined the units before
  // it, and the joined unit started 0.4 s before its last word however long before that its first word was sung
  const k = p.units.findIndex((u, i) => i > 0 && u.lineIds[0] === p.units[i - 1].lineIds[0] && u.words.at(-1)!.sung - p.units[i - 1].words[0].sung > 0.62);
  assert.ok(k > 0, 'a line whose first and last units span over 0.6 s');
  const [a, b] = [p.units[k - 1], p.units[k]];
  const start = b.words.at(-1)!.sung - 0.4;
  const joined: Unit = { ...b, words: [...a.words, ...b.words], letters: b.letters.map(l => ({ ...l, word: l.word + a.words.length })), start, enter: 2 / 24, whole: start + 2 / 24 };
  const f = partFigures({ ...p, units: p.units.flatMap((u, i) => (i === k - 1 ? [] : i === k ? [joined] : [u])) }, all, mine, 24);
  assert.ok(f.lateDrawn.length > 0 && f.lateRead.length > 0, 'a joined unit that starts late is caught');
  // need test: a unit short of its 0.25 s away from any bound is caught too
  const cutShort = { ...p, units: p.units.map((u, i) => (i === 0 ? { ...u, exit: u.whole + 0.1, gone: u.whole + 0.1 } : u)) };
  assert.ok(partFigures(cutShort, all, mine, 24).shortFree.length > 0);
});

// ---------------------------------------------------------------- the beat squash at any frame rate, and no bare letter (fix round 4)

/** The beats a plan's units squash on (each squash starts on its beat, or under a frame after it), and the units that squash. */
const squashBeats = (p: StylePlan) => {
  const out: number[] = [];
  for (const u of p.units)
    for (const c of u.changes)
      if (c.kind === 'squash') {
        const k = BEATS.findIndex(b => c.t >= b.t - 1e-9 && c.t < b.t + p.frame);
        assert.ok(k >= 0, `"${texts(u)}" squashes at ${c.t.toFixed(3)} s, off the beat`);
        out.push(k);
      }
  return { beats: out.sort((x, y) => x - y), units: p.units.filter(u => u.changes.some(c => c.kind === 'squash')).length };
};

test('balloon-letters: the beat squash is the same at 24, 30 and 60 fps: on the demo the units squash on the same beats at every rate (a beat counts from 0.25 s after the unit has landed), and a squash never shows inside the first 0.25 s of whole frames', () => {
  const lines = demoSong();
  const plans = [24, 30, 60].map(fps => planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), fps));
  const [a, b, c] = plans.map(squashBeats);
  console.log(`units with at least one squash on a beat (a 'squash' change in the plan), default look, the whole demo: ${[a, b, c].map((x, i) => `${x.units} of ${plans[i].units.length} at ${[24, 30, 60][i]} fps`).join(', ')}; beats squashed on: ${[a, b, c].map(x => x.beats.length).join(' / ')}`);
  assert.ok(a.beats.length >= 10);
  assert.deepEqual(b.beats, a.beats, 'the same beats at 30 fps as at 24');
  assert.deepEqual(c.beats, a.beats, 'the same beats at 60 fps as at 24');
  assert.deepEqual([b.units, c.units], [a.units, a.units]);
  // every unit with a beat in its window (from 0.25 s after it has landed to 0.36 s before its exit) squashes
  for (const p of plans) assert.equal(p.units.filter(u => BEATS.some(x => x.t >= u.whole + WHOLE - 1e-9 && x.t <= u.exit - SQUASH_TIME)).length, squashBeats(p).units);
  // (that no squash shows in a unit's first 0.25 s whole is in the reading bars, on drawn frames at each rate)
  // need test: the fix base's window, opened a frame-rounded 0.25 s after landing (8 frames at 30 fps), drops beats at 30 fps
  const based = plans.map(p => ({ ...p, units: p.units.map(u => ({ ...u, changes: BEATS.filter(x => x.t >= u.whole + aimOf(p.frame) - 1e-9 && x.t <= u.exit - SQUASH_TIME).map(x => ({ t: x.t, kind: 'squash' as const })) })) }));
  const [x, y] = based.map(squashBeats);
  assert.notDeepEqual(y.beats, x.beats, 'the fix base squashes on other beats at 30 fps than at 24');
});

/** The multi-letter units whose first drawn frame shows exactly one letter, with `pose` drawing the frames. */
const loneFirst = (p: StylePlan, fps: number, pose: (p: StylePlan, t: number) => Drawn[] = poseAt) => {
  const first = new Map<string, number>();
  for (let k = 0; k / fps < DEMO_END; k++) {
    const count = new Map<string, number>();
    for (const d of pose(p, k / fps)) count.set(d.unit, (count.get(d.unit) ?? 0) + 1);
    for (const [id, n] of count) if (!first.has(id)) first.set(id, n);
  }
  return p.units.filter(u => u.letters.length > 1 && first.get(u.id) === 1);
};

test('balloon-letters: no bare letter at a handover: a unit\'s first drawn frame shows every one of its letters (those whose turn has not come wait at the start of their bounce), at 24, 30 and 60 fps on the whole demo, in every look', () => {
  const lines = demoSong();
  for (const fps of [24, 30, 60])
    for (const given of LOOKS) {
      const p = planOf(lines, given, DEMO_REGION, manifestOf(DEMO_END, lines), fps);
      const lone = loneFirst(p, fps);
      assert.equal(lone.length, 0, `${fps} fps ${JSON.stringify(given)}: ${lone.length} units start as one letter: ${lone.slice(0, 4).map(texts).join(', ')}`);
      // and every letter of it: none absent on the first frame
      for (const u of p.units) {
        const t = Math.ceil(u.start * fps - 1e-6) / fps;
        if (t < u.gone - 1e-6) assert.equal(poseAt(p, t).filter(d => d.unit === u.id).length, u.letters.length, `${fps} fps: "${texts(u)}" at ${t.toFixed(3)} s`);
      }
    }
  // the stagger is still there as motion: on a unit's first frame the first letter is further into its bounce than the last
  const p = planOf([line('a', 'balloon', 2, 4, [2])], {}, REGION, manifestOf(), 60);
  const ds = poseAt(p, p.units[0].start + 1 / 60);
  assert.ok(Math.hypot(ds[0].m[0], ds[0].m[1]) > Math.hypot(ds.at(-1)!.m[0], ds.at(-1)!.m[1]) + 0.1, 'the first letter is bigger than the last on the second frame');
  // need test: the fix base's stagger (a letter absent until its turn) is caught
  const demo = planOf(lines, {}, DEMO_REGION, manifestOf(DEMO_END, lines), 30);
  const absent = (q: StylePlan, t: number) =>
    poseAt(q, t).filter(d => {
      const u = q.units.find(x => x.id === d.unit)!;
      const n = u.letters.length;
      const stagger = n > 1 ? Math.max(u.enter - LETTER, 0.2 * u.enter) : 0;
      return t >= u.start + (n > 1 ? (stagger * u.letters[d.letter].order) / (n - 1) : 0) - 1e-6;
    });
  assert.ok(loneFirst(demo, 30, absent).length > 100);
});
