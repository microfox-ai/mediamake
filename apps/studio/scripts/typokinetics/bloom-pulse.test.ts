// bloom-pulse's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (poseAt, frame by frame, at 24, 30 and 60 fps).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/bloom-pulse/options.ts';
import {
  BEAT_PEAK,
  boxesAt,
  CHANGES,
  EARLY,
  EDGE_CONTRAST,
  FLOOR,
  edgeContrast,
  glowAt,
  glowCap,
  GO,
  GROUNDS,
  inksOf,
  KEY_PEAK,
  LIGHT_BLUR,
  parseColour,
  pictureOf,
  plan,
  poseAt,
  REST,
  REST_LIGHT,
  RISE,
  swellAt,
  AT_HANDOVER,
  PRE,
  settle,
  SWELL_GAP,
  TURN_GAP,
  WHOLE,
  type Pose,
  type StylePlan,
} from '../../src/typokinetics/bloom-pulse/plan.ts';
import { scorePicture } from '../../src/typokinetics/score.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { PictureWant, Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: eae180d40065 (a four-row stack, a hot halation, one word swapping in place while the frame
// inverts) is the default; f37a9bbb0d71 (bold white capitals with a soft white glow that breathes, nothing swaps or
// inverts) is a white glow with no turns and no swaps. The third look is the other far end of the options: the square
// face with the picture turning on the beat.
const WHITE = { bloom: { colour: '#ffffff', core: '#ffffff', size: 0.3 }, invert: 'off', swap: false };
const BEATS = { face: 'block', invert: 'beats' };
const VARIANTS = [WHITE, BEATS];
conform('bloom-pulse', { plan, boxesAt, optionsOf, DEFAULTS, picture: pictureOf }, { variants: VARIANTS });

const FPS = 30;
const DEMO_FPS = [24, 30, 60];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const name = (g: unknown) => JSON.stringify(g);
type Beat = { t: number; strength: number };
/** Beats every `step` s from `from` to `to`, every fourth one strong. */
const beatsOf = (step = 0.5, from = 0.088, to = 205): Beat[] =>
  Array.from({ length: Math.floor((to - from) / step) }, (_, i) => ({ t: from + i * step, strength: [0.8, 0.2, 0.5, 0.2][i % 4] }));
const manifestOf = (duration = 220, lyrics: LyricLine[] = [], beats: Beat[] = beatsOf()) =>
  ({ lyrics, beats: { bpm: null, list: beats }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next), or with no word times when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = FPS) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number, fps = FPS) => Array.from({ length: Math.max(0, Math.round((to - from) * fps)) }, (_, i) => from + i / fps);
const endOf = (lines: LyricLine[]) => Math.max(...lines.map(l => l.end)) + 3;

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word; the first word marked. */
const run = (count: number, words: number, step: number, gap: number) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times, `<b>${texts[0]}</b> ${texts.slice(1).join(' ')}`));
    t = times[words - 1] + gap;
  }
  return out;
};
/** A chant that repeats a line with its last word changed, a line every 2 s. */
const swapChant = () =>
  Array.from({ length: 8 }, (_, i) => {
    const last = i % 2 ? 'mid' : 'peak';
    const t = 1 + 2 * i;
    return line(`p${i}`, `this is so ${last}`, t, t + 1.6, [t, t + 0.35, t + 0.7, t + 1.05], `this is so <b>${last}</b>`);
  });

/** The whole demo song (200.5 s): each line's start, end, word times, marked words and its words' letter counts; the
 * words are stand-ins of those lengths, each sung until the next starts (the last until its line ends). */
// prettier-ignore
const DEMO: [number, number, number[], number[], number[]][] = [[0.02,1.21,[0.02,0.7],[0],[4,3]],[2.04,3.05,[2.04,2.66],[0],[4,3]],[4.04,4.88,[4.04,4.66],[0],[3,3]],[6.02,6.74,[6.02,6.64],[0],[5,3]],[8,9.07,[8,8.68],[0],[4,3]],[9.78,10.95,[9.78,10.66],[0],[4,3]],[12.03,12.95,[12.03,12.68],[0],[3,3]],[13.78,16.04,[13.78,14,14.56],[2],[3,6,8]],[16.04,16.56,[16.04,16.4],[0],[7,3]],[16.56,17.04,[16.56,16.84],[0],[4,3]],[17.04,17.82,[17.04,17.34,17.44,17.52],[0],[5,2,1,6]],[18.04,18.84,[18.04,18.26,18.54],[0,2],[6,2,5]],[18.84,19.82,[18.84,18.92,19.04,19.34,19.42,19.56],[5],[2,3,6,2,3,5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[3],[5,3,1,3,4]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[4],[1,5,4,3,5]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[1,4],[1,4,3,3,8]],[22.86,23.98,[22.86,22.96,23.26,23.4],[2,3],[1,4,6,9]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[1],[1,7,2,4,6]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[2],[3,1,5,2,3,4]],[26.04,26.82,[26.04,26.46],[0],[8,9]],[26.82,27.88,[26.82,26.9,27,27.22,27.4,27.5],[2],[1,3,8,4,3,5]],[27.88,28.32,[27.88],[0],[7]],[28.32,28.94,[28.32,28.44,28.57],[1,2],[3,5,6]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[1],[1,8,2,1,7]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[3],[3,3,4,7,5]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[5],[2,3,4,6,3,6]],[31.84,32.84,[31.84,31.94,32.2,32.54],[2,3],[1,5,5,5]],[32.84,33.34,[32.84,32.9,33.08],[2],[1,5,5]],[33.34,33.88,[33.34,33.4,33.5],[2],[1,5,5]],[33.88,34.86,[33.88,34.04,34.34,34.47],[1,3],[1,5,5,4]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[5],[3,1,4,2,3,5]],[36.04,36.83,[36.04,36.34],[0,1],[6,7]],[36.83,37.94,[36.83,37.04,37.59],[1],[2,13,4]],[37.94,38.83,[37.94,38.2,38.46],[0,1],[5,9,8]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[1,4],[1,5,4,2,5]],[39.83,40.72,[39.83,39.96,40.28,40.4],[3],[1,6,3,6]],[40.72,41.94,[40.72,40.94,41.08,41.45],[2],[4,1,10,5]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[4],[1,6,4,2,4]],[42.78,43.78,[42.78,42.92,43.02,43.28,43.4,43.5],[5],[5,2,6,4,3,5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[1,3],[6,6,3,4]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[4],[3,3,3,3,7]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[4,5],[2,3,3,5,5,8]],[46.71,47.82,[46.71,46.9,47.02,47.2],[3],[4,3,6,9]],[47.82,48.84,[47.82,48,48.54],[2],[3,7,5]],[48.84,49.82,[48.84,49.01,49.54],[2],[3,7,6]],[49.82,50.82,[49.82,49.98,50.46],[2],[5,8,5]],[50.82,52.06,[50.82,50.94,51.04,51.56],[3],[4,3,5,7]],[52.06,52.82,[52.06,52.16,52.44,52.54],[3],[3,5,3,3]],[52.82,53.94,[52.82,52.94,53.04,53.34,53.54],[2,4],[4,3,3,2,4]],[53.94,54.86,[53.94,54.1,54.42],[1,2],[3,6,8]],[54.86,55.78,[54.86,54.94,55,55.44,55.66],[3,4],[3,3,8,3,4]],[55.78,56.84,[55.78,56,56.54],[2],[3,7,5]],[56.84,57.82,[56.84,57.01,57.56],[2],[3,7,6]],[57.82,58.82,[57.82,57.98,58.45],[2],[5,8,5]],[58.82,60.02,[58.82,58.94,59.04,59.54],[3],[4,3,5,7]],[60.14,60.82,[60.14,60.3,60.44,60.54],[3],[3,5,3,3]],[60.82,61.92,[60.82,60.92,61.04,61.32,61.56],[2,4],[4,3,3,2,4]],[61.92,62.86,[61.92,62.09,62.32],[1,2],[3,6,8]],[62.86,63.84,[62.86,62.94,63.09,63.44,63.66],[3,4],[3,3,8,3,4]],[64.02,64.81,[64.02,64.65],[0],[4,3]],[66.03,66.8,[66.03,66.65],[0],[4,3]],[68.04,68.78,[68.04,68.66],[0],[3,3]],[70.02,70.72,[70.02,70.64],[0],[5,3]],[72.04,72.8,[72.04,72.64],[0],[4,3]],[74.02,74.81,[74.02,74.68],[0],[4,3]],[76.03,76.74,[76.03,76.66],[0],[3,3]],[77.76,79.75,[77.76,78.02,78.54],[2],[3,6,8]],[79.75,80.84,[79.75,80.56],[0,1],[13,3]],[80.84,81.94,[80.84,80.94,81.08,81.52],[2],[3,3,9,5]],[81.94,82.84,[81.94,82.04,82.3,82.42,82.52],[4],[1,6,2,3,4]],[82.84,83.86,[82.84,82.94,83.02,83.2,83.38,83.47],[5],[3,1,4,3,3,6]],[83.86,84.84,[83.86,84.28,84.44,84.5],[0,3],[4,2,3,6]],[84.84,85.9,[84.84,84.95,85,85.33,85.54],[2],[2,3,6,2,6]],[85.9,86.92,[85.9,86.02,86.22,86.3,86.5],[4],[4,7,1,3,6]],[86.92,87.75,[86.92,87.04,87.34,87.47],[1,3],[3,4,4,6]],[87.75,88.78,[87.75,88.26,88.66],[0],[10,6,2]],[88.78,89.92,[88.78,88.92,89,89.34,89.44,89.54],[2],[4,3,6,2,3,5]],[89.92,90.74,[89.92,90,90.3,90.44,90.48],[4],[1,5,4,1,6]],[90.74,91.92,[90.74,90.94,91.02,91.28,91.4],[4],[3,1,8,3,5]],[91.92,92.8,[91.92,92.02,92.22,92.42,92.5],[1],[2,6,2,3,6]],[92.8,93.92,[92.8,92.92,93.02,93.34,93.42,93.54],[2],[4,1,6,2,3,5]],[93.92,95.06,[93.92,94.04,94.21,94.4,94.5],[1],[2,6,2,4,7]],[95.06,95.66,[95.06,95.32,95.4],[0,2],[5,3,5]],[95.66,96.82,[95.66,95.76,96.08,96.34,96.58],[2,3,4],[2,4,4,6,4]],[96.82,97.81,[96.82,96.95,97.02,97.2,97.52],[2],[3,3,5,4,6]],[97.81,98.84,[97.81,98.02,98.26,98.42,98.5],[1,2],[1,4,4,3,6]],[98.84,99.62,[98.84,98.94,99.04,99.28],[2,3],[3,1,6,5]],[99.88,100.82,[99.88,99.98,100.22,100.45],[1,2],[3,5,6,4]],[100.82,101.75,[100.82,100.92,101.04,101.18,101.4],[2,4],[3,3,3,3,7]],[101.75,102.62,[101.75,101.86,101.97,102.32,102.42],[2,4],[3,1,7,1,7]],[102.72,103.76,[102.72,102.92,103.04,103.22,103.32,103.44],[3,4,5],[3,3,3,6,3,4]],[103.76,104.78,[103.76,103.85,104.06,104.22,104.33,104.52],[2],[2,7,5,2,2,5]],[104.78,105.82,[104.78,104.92,105.02,105.2,105.52],[2],[4,3,4,3,4]],[105.82,106.84,[105.82,105.92,106.02,106.28,106.42],[2],[3,3,4,4,5]],[106.84,107.78,[106.84,106.95,107.32,107.42,107.54],[4],[3,4,2,3,4]],[107.78,108.84,[107.78,107.92,108.02,108.28,108.42],[2],[6,3,4,4,7]],[108.84,109.84,[108.84,109.04,109.32,109.44],[1],[3,4,3,6]],[109.84,110.8,[109.84,109.9,110.07,110.44,110.57],[2],[3,3,8,3,3]],[110.8,111.28,[110.8,110.9],[1],[3,7]],[111.28,111.84,[111.28,111.38,111.48],[2],[3,2,7]],[111.84,112.82,[111.84,112,112.34],[2],[3,7,5]],[112.82,113.82,[112.82,113,113.34],[2],[3,7,6]],[113.82,114.8,[113.82,114,114.45],[2],[5,8,5]],[114.8,115.92,[114.8,114.94,115.04,115.57],[3],[4,3,5,7]],[116.07,116.82,[116.07,116.17,116.44,116.54],[3],[3,5,3,3]],[116.82,117.92,[116.82,116.94,117.04,117.34,117.56],[2,4],[4,3,3,2,4]],[117.92,118.86,[117.92,118.08,118.44],[1,2],[3,6,8]],[118.86,119.78,[118.86,118.96,119.06,119.44,119.64],[3,4],[3,3,8,3,4]],[119.78,120.84,[119.78,120,120.52],[2],[3,7,5]],[120.84,121.82,[120.84,121,121.54],[2],[3,7,6]],[121.82,122.8,[121.82,122,122.44],[2],[5,8,5]],[122.8,123.92,[122.8,122.94,123.04,123.52],[3],[4,3,5,7]],[124.06,124.8,[124.06,124.12,124.44,124.56],[3],[3,5,3,3]],[124.8,125.92,[124.8,124.94,125.04,125.44,125.56],[2,4],[4,3,3,2,4]],[125.92,126.84,[125.92,126.09,126.31],[1,2],[3,6,8]],[126.84,127.88,[126.84,126.96,127.06,127.44,127.66],[3,4],[3,3,8,3,4]],[128,129.07,[128,128.68],[0],[4,3]],[130,131.08,[130,130.68],[0],[4,3]],[131.94,133.08,[131.94,132.68],[0],[3,3]],[134.02,135.07,[134.02,134.68],[0],[5,3]],[136.04,137.07,[136.04,136.74],[0],[4,3]],[137.99,138.68,[137.99,138.54],[0],[4,3]],[139.79,140.69,[139.79,140.05],[0],[3,3]],[141.8,143.9,[141.8,142.04,142.5],[2],[3,6,8]],[143.9,144.8,[143.9,143.96,144.02,144.36,144.47,144.58],[2],[3,3,5,3,3,5]],[144.8,145.85,[144.8,144.9,145,145.34,145.46,145.58],[2],[3,3,5,3,3,5]],[145.85,146.84,[145.85,145.92,146.08,146.34,146.42,146.52],[2],[3,3,4,2,3,5]],[146.84,147.8,[146.84,146.94,147.04,147.31,147.4,147.5],[2],[4,4,5,2,3,6]],[147.8,148.36,[147.8,147.94,148.04],[1,2],[3,3,7]],[148.36,148.88,[148.36,148.46],[0,1],[3,7]],[148.88,149.35,[148.88,149.06],[0,1],[3,7]],[149.35,149.86,[149.35,149.6],[0,1],[3,4]],[149.86,150.84,[149.86,149.92,150.06,150.34,150.42,150.56],[5],[3,3,4,2,4,4]],[150.84,151.84,[150.84,150.96,151.04,151.2,151.3,151.52],[2,5],[2,1,4,2,2,5]],[151.84,152.84,[151.84,151.92,152.06,152.2,152.3,152.56],[5],[1,5,4,2,2,5]],[152.84,153.82,[152.84,152.9,153.06,153.2,153.3,153.42],[5],[1,5,4,2,2,5]],[153.82,154.84,[153.82,153.92,154.04,154.35,154.54],[2,3],[3,3,5,3,7]],[154.84,155.73,[154.84,154.9,155,155.23],[2,3],[2,3,5,8]],[155.73,156.94,[155.73,156,156.3,156.4,156.5],[1,4],[2,6,3,3,6]],[156.94,157.92,[156.94,157.04,157.3,157.4,157.5],[1,4],[3,6,3,6,5]],[157.92,158.86,[157.92,158.06,158.33],[1,2],[3,6,8]],[158.86,159.33,[158.86,158.94,159.1],[2],[3,4,7]],[159.33,160.33,[159.33,159.96,160.08],[0,1,2],[7,2,4]],[161.84,162.84,[161.84,162.02,162.52],[2],[3,7,5]],[162.84,163.84,[162.84,163.01,163.54],[2],[3,7,6]],[163.84,164.8,[163.84,163.98,164.44],[2],[5,8,5]],[164.8,166.06,[164.8,164.94,165.04,165.54],[3],[4,3,5,7]],[166.06,166.82,[166.06,166.16,166.44,166.54],[3],[3,5,3,3]],[166.82,167.94,[166.82,166.92,167.04,167.42,167.54],[2,4],[4,3,3,2,4]],[167.94,168.86,[167.94,168.08,168.32],[1,2],[3,6,8]],[168.86,169.78,[168.86,168.96,169.06,169.47,169.64],[3,4],[3,3,8,3,4]],[169.78,170.82,[169.78,170,170.54],[2],[3,7,5]],[170.82,171.82,[170.82,171.02,171.56],[2],[3,7,6]],[171.82,172.82,[171.82,171.98,172.44],[2],[5,8,5]],[172.82,173.97,[172.82,172.94,173.04,173.54],[3],[4,3,5,7]],[174.08,174.82,[174.08,174.18,174.44,174.54],[3],[3,5,3,3]],[174.82,175.97,[174.82,174.94,175.04,175.42,175.54],[2,4],[4,3,3,2,4]],[175.97,176.86,[175.97,176.06,176.32],[1,2],[3,6,8]],[176.86,177.88,[176.86,176.96,177.06,177.47,177.66],[3,4],[3,3,8,3,4]],[178.02,179.07,[178.02,178.68],[0],[4,3]],[180.04,181.07,[180.04,180.7],[0],[4,3]],[182.04,182.94,[182.04,182.64],[0],[3,3]],[184.04,184.81,[184.04,184.62],[0],[5,3]],[186,187.07,[186,186.7],[0],[4,3]],[188.02,189.07,[188.02,188.7],[0],[4,3]],[190.05,190.94,[190.05,190.64],[0],[3,3]],[191.76,198.53,[191.76,192.02,192.48],[2],[3,6,8]],[199.56,200.49,[199.56,199.8,200.04],[0,1,2],[2,3,7]]];
const STAND_IN = 'abcdefghijklmnopqrstuvwxyz';
const demoSong = (): LyricLine[] =>
  DEMO.map(([start, end, times, marks, lengths], i) => {
    const texts = lengths.map((n, k) => STAND_IN.slice((i + k) % 7, ((i + k) % 7) + n));
    return line(`s${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '));
  });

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
  'a back-to-back line at 0.12 s a word': run(6, 5, 0.12, 0.15),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a 12-word line at 0.3 s a word': run(2, 12, 0.3, 1),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
  'a chant that changes one word': swapChant(),
};

// ---------------------------------------------------------------------------------------------------------------
// What the frames show

/** A word's place: its block, its row and its index in the plan's words. */
const wordRows = (p: StylePlan) => {
  const out = new Map<number, { block: number; row: number; kept: boolean }>();
  for (const b of p.blocks) b.rows.forEach((r, q) => r.words.forEach(k => out.set(k, { block: b.index, row: q, kept: r.kept })));
  return out;
};

type Sweep = {
  /** Per word: the first frame it shows at all, the first it is readable (its row at 0.9 or more, not faint). */
  first: Map<number, number>;
  readable: Map<number, number>;
  /** Per block: seconds drawn whole (every row at 0.9 or more, not faint). */
  whole: Map<number, number>;
  /** Frames where a row of a block that has been replaced is drawn above 0.05 later than GO and a frame after the next
   * block was first drawn; frames that show only rows of replaced blocks; seconds with replaced rows drawn, the longest
   * such stand. */
  late: string[];
  onlyOld: string[];
  /** Frames where rows of two blocks both show at half strength or more, and the handovers they fall in. */
  mixed: string[];
  mixedHandovers: Set<number>;
  /** The largest one-frame change of the glow's strength and of its width (as a part of its state's rest width) away
   * from turns, and the strength's step on a turn's frame. */
  strengthStep: number;
  widthStep: number;
  turnStep: number;
  oldSeconds: number;
  oldLongest: number;
  /** The moments the unit changes: a swell starting, the letters turning, a key-colour arrival (one a frame). */
  changes: number[];
  swellStarts: number[];
  keyArrivals: number[];
  /** The steepest one-frame rise of the glow (frames where the picture turns aside: the change rides the turn), and
   * frames where the letters lose their edge on it at its full alpha. */
  steepest: number;
  lowContrast: string[];
  /** Frames on the turned picture whose glow rests weaker than REST_LIGHT less its breath, or narrower than LIGHT_BLUR
   * times the plain picture's at that strength. */
  faintRing: string[];
  /** Frames where the letters' turn and the picture's disagree. */
  disagree: string[];
  most: number;
};
const sweep = (p: StylePlan, lines: LyricLine[], fps: number, manifest: Manifest, poseOf: (t: number) => Pose = t => poseAt(p, t), from = 0, to = endOf(lines)): Sweep => {
  const out: Sweep = { first: new Map(), readable: new Map(), whole: new Map(), late: [], onlyOld: [], mixed: [], mixedHandovers: new Set(), strengthStep: 0, widthStep: 0, turnStep: 0, oldSeconds: 0, oldLongest: 0, changes: [], swellStarts: [], keyArrivals: [], steepest: 0, lowContrast: [], faintRing: [], disagree: [], most: 0 };
  const firstDrawn = new Map<number, number>();
  let lastTurn = -Infinity;
  let lastRise = -Infinity;
  let stand = 0;
  const want = pictureOf(lines, p.o, manifest);
  let prev: Pose | null = null;
  let prevRise = false;
  const o = p.o;
  for (const t of frames(from, to, fps)) {
    const pose = poseOf(t);
    const change = new Set<string>();
    if (pose.rows.length) {
      // the words that show, and those that read
      for (const r of pose.rows) {
        const b = p.blocks[r.block];
        for (const k of b.rows[r.row].words) {
          if (!out.first.has(k)) out.first.set(k, t);
          if (!r.ghost && r.alpha >= 0.9 && !out.readable.has(k)) out.readable.set(k, t);
        }
      }
      for (const r of pose.rows) if (!firstDrawn.has(r.block)) firstDrawn.set(r.block, t);
      const strong = [...new Set(pose.rows.filter(r => r.alpha >= 0.5).map(r => r.block))];
      if (strong.length > 1) {
        out.mixed.push(`${t.toFixed(3)} s: blocks ${strong.join(', ')}`);
        out.mixedHandovers.add(Math.min(...strong));
      }
      // a block is replaced once the next one is drawn; its rows go within GO and a frame
      const replaced = (bi: number) => firstDrawn.has(bi + 1) && t >= firstDrawn.get(bi + 1)! - 1e-9;
      const old = pose.rows.filter(r => replaced(r.block));
      for (const r of old) if (r.alpha > 0.05 && t > firstDrawn.get(r.block + 1)! + GO + 1 / fps + 1e-9) out.late.push(`${t.toFixed(3)} s: "${r.text}" at ${r.alpha.toFixed(2)}`);
      // by the plan: a block is replaced from the next block's first word on
      const gone = pose.rows.filter(r => p.blocks[r.block + 1] && t >= p.blocks[r.block + 1].from - 1e-9);
      if (gone.length && gone.length === pose.rows.length) out.onlyOld.push(`${t.toFixed(3)} s`);
      stand = old.length ? stand + 1 / fps : 0;
      if (old.length) out.oldSeconds += 1 / fps;
      out.oldLongest = Math.max(out.oldLongest, stand);
      for (const bi of new Set(pose.rows.map(r => r.block))) {
        const b = p.blocks[bi];
        const mine = pose.rows.filter(r => r.block === bi && !r.ghost && r.alpha >= 0.9);
        if (mine.length === b.rows.length) out.whole.set(bi, (out.whole.get(bi) ?? 0) + 1 / fps);
      }
      out.most = Math.max(out.most, domNodes(pose));
      // the letters' edge on the glow beside them at its full alpha, on the picture taken black (as it is) or white (turned)
      if (pose.glow) {
        const ground = pose.turned ? GROUNDS.white : GROUNDS.black;
        for (const ink of inksOf(o, pose.turned)) {
          const c = edgeContrast(o, ink, ground, pose.glow.strength);
          if (c < EDGE_CONTRAST - 1e-6) out.lowContrast.push(`${t.toFixed(3)} s: ${c.toFixed(2)}`);
        }
        if (pose.turned) {
          const size = Math.max(...pose.rows.filter(r => !r.ghost).map(r => r.size));
          const plainBlur = size * o.bloom.size * (0.45 + 0.55 * pose.glow.strength);
          if (pose.glow.strength < Math.min(REST_LIGHT - 0.05, p.caps.turned) - 1e-6 || pose.glow.blur < LIGHT_BLUR * plainBlur - 1e-6)
            out.faintRing.push(`${t.toFixed(3)} s: ${pose.glow.strength.toFixed(2)}`);
        }
      }
      if ((want(t) === 'light') !== pose.turned) out.disagree.push(`${t.toFixed(3)} s`);
    }
    if (prev && pose.rows.length && prev.rows.length) {
      if (pose.turned !== prev.turned) change.add('turn');
      // a key colour arriving: a marked word in the key colour at half strength or more that was not before
      const keyed = (q: Pose) => new Set(q.rows.filter(r => r.alpha >= 0.5 && r.words.some(w => w.key)).map(r => r.key));
      const before = keyed(prev);
      for (const k of keyed(pose)) if (!before.has(k) && !pose.rows.find(r => r.key === k)!.kept) change.add('key');
      if (change.has('key')) out.keyArrivals.push(t);
      const g0 = prev.glow?.strength ?? 0;
      const g1 = pose.glow?.strength ?? 0;
      const same = pose.turned === prev.turned;
      if (pose.glow && prev.glow) {
        if (same) {
          const unitOf = (q: Pose) => Math.max(...q.rows.filter(r => !r.ghost).map(r => r.size)) * o.bloom.size;
          const restW = (0.45 + 0.55 * (pose.turned ? REST_LIGHT : REST)) * (pose.turned ? LIGHT_BLUR : 1);
          out.strengthStep = Math.max(out.strengthStep, Math.abs(g1 - g0));
          out.widthStep = Math.max(out.widthStep, Math.abs(pose.glow.blur / unitOf(pose) - prev.glow.blur / unitOf(prev)) / restW);
        } else out.turnStep = Math.max(out.turnStep, Math.abs(g1 - g0));
      }
      // a swell shows as the glow's strength × width rising (on the light picture mostly the width)
      const figOf = (q: Pose) => q.glow!.strength * (q.glow!.blur / (Math.max(...q.rows.filter(r => !r.ghost).map(r => r.size)) * o.bloom.size));
      const rise = pose.glow && prev.glow && same ? (figOf(pose) - figOf(prev)) * fps > 1 : false;
      if (pose.glow && prev.glow && same) out.steepest = Math.max(out.steepest, g1 - g0);
      if (!same) lastTurn = t;
      // a rise that goes on after a turn (a swell rising, held at the cap, when the picture turned) is the same swell
      const resumed = lastTurn > lastRise && t - lastRise <= RISE + 2 / fps;
      if (rise) lastRise = t;
      if (rise && !prevRise && !resumed) {
        change.add('swell');
        out.swellStarts.push(t);
      }
      // a turn's frame neither starts nor ends a swell (the change rides the turn)
      if (same) prevRise = rise;
    } else prevRise = false;
    // things that change together count once: within a couple of frames is the same moment to the eye
    if (change.size && !(out.changes.length && t - out.changes[out.changes.length - 1] < 2.5 / fps - 1e-9)) out.changes.push(t);
    prev = pose;
  }
  return out;
};
/** The page's elements for a pose as index.tsx draws it: the clip, the filter (svg, defs, filter, blur, matrix, transfer
 * and its 4 functions), the glow layer and its copies of the lit rows, each row, and a span for each key word. */
const domNodes = (pose: Pose) => {
  const lit = pose.rows.filter(r => !r.ghost).length;
  const spans = pose.rows.reduce((c, r) => c + r.words.filter(w => w.key).length, 0);
  return 1 + (pose.glow && pose.glow.strength > 0.005 ? 10 + 1 + lit : 0) + pose.rows.length + spans;
};
/** bloom-pulse before fix round 1: the old rows the new block does not share waited at 0.16 until their place was taken,
 * and a new row's first frame was drawn at nothing. For need tests. */
const legacy = (p: StylePlan) => (t: number): Pose => {
  const pose = poseAt(p, t);
  const rows = pose.rows.filter(r => !r.ghost && (r.kept || Math.abs(t - p.blocks[r.block].rows[r.row].on) > 1e-6));
  for (const a of p.blocks) {
    const b = p.blocks[a.index + 1];
    if (!a.swaps || !b || t < a.to - 1e-9) continue;
    a.rows.forEach((r, q) => {
      if (!r.leaves || t >= Math.max(b.from, b.rows[q].on) - 1e-9) return;
      rows.push({ key: `${a.id}-${q}`, block: a.index, row: q, text: r.text, words: r.words.map(k => ({ text: p.words[k].text, key: false })), x: r.x, y: r.y, w: r.w, h: r.h, size: a.size, alpha: 0.16, ghost: true, kept: false });
    });
  }
  return { ...pose, rows };
};
/** bloom-pulse at fix round 1 (ef8f43b6): the leaving rows at full strength up to the new block's first word, then
 * fading from 1 over GO. For need tests. */
const roundOne = (p: StylePlan) => (t: number): Pose => {
  const pose = poseAt(p, t);
  return {
    ...pose,
    rows: pose.rows.map(r => {
      const b = p.blocks[r.block];
      const row = b.rows[r.row];
      if (!b.swaps || !row.leaves) return r;
      const alpha = t < b.to - 1e-9 ? Math.max(0.2, Math.min(1, (t - row.on) / 0.06)) : 1 - (t - b.to) / GO;
      return { ...r, alpha };
    }),
  };
};
/** bloom-pulse at fix round 1: on the light picture a swell rose the same share of the way to full, and the ring kept
 * its width. For need tests. */
const roundOneLight = (p: StylePlan) => (t: number): Pose => {
  const pose = poseAt(p, t);
  if (!pose.glow || !pose.turned) return pose;
  const { env, peak } = swellAt(p, t);
  const top = REST_LIGHT + ((peak - REST) / (1 - REST)) * (1 - REST_LIGHT);
  const strength = Math.min(1, REST_LIGHT + 0.05 * Math.sin((2 * Math.PI * t) / 2.4) + (env ? (top - REST_LIGHT) * env : 0));
  const unit = Math.max(...pose.rows.filter(r => !r.ghost).map(r => r.size)) * p.o.bloom.size;
  return { ...pose, glow: { ...pose.glow, strength, blur: unit * (0.45 + 0.55 * strength) * LIGHT_BLUR } };
};
/**
 * How big each swell is drawn: per swell that stays on one picture through its rise, the change in strength × width
 * (the width as the blur over the letters' size × bloom.size) from the frame before it to its peak, and the width's
 * growth; grouped by picture (dark, light) and kind (beat, key).
 */
const swellSizes = (p: StylePlan, fps: number, poseOf: (t: number) => Pose = t => poseAt(p, t)) => {
  const out: Record<string, { size: number[]; widen: number[] }> = {};
  const fig = (q: Pose) => {
    const unit = Math.max(...q.rows.filter(r => !r.ghost).map(r => r.size)) * p.o.bloom.size;
    return { g: q.glow!.strength * (q.glow!.blur / unit), w: q.glow!.blur / unit };
  };
  for (const sw of p.swells) {
    const before = Math.ceil(sw.t * fps - 1e-9) / fps - 1 / fps;
    const span = frames(before, sw.t + RISE + 2 / fps, fps).map(t => before + Math.round((t - before) * fps) / fps);
    const poses = span.map(poseOf);
    if (poses.some(q => !q.glow) || poses.some(q => q.turned !== poses[0].turned)) continue;
    const g0 = fig(poses[0]);
    const peak = poses.slice(1).map(fig).reduce((a, b) => (b.g > a.g ? b : a));
    const key = `${poses[0].turned ? 'light' : 'dark'} ${sw.peak >= KEY_PEAK - 1e-9 ? 'key' : 'beat'}`;
    (out[key] ??= { size: [], widen: [] }).size.push(peak.g - g0.g);
    out[key].widen.push(peak.w / g0.w);
  }
  return out;
};
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const perSecond = (times: number[]) => Math.max(0, ...times.map(a => times.filter(x => x >= a - 1e-9 && x < a + 1 - 1e-9).length));

const checkReading = (p: StylePlan, lines: LyricLine[], fps: number, s: Sweep, label: string) => {
  const rows = wordRows(p);
  p.words.forEach((w, k) => {
    const first = s.first.get(k);
    const read = s.readable.get(k);
    assert.ok(read !== undefined && first !== undefined, `${label}: the word sung at ${w.s.toFixed(2)} s is never readable`);
    assert.ok(read! <= w.s + 0.2 + 1e-6, `${label}: the word sung at ${w.s.toFixed(2)} s is readable only at ${read!.toFixed(3)} s`);
    if (!rows.get(k)!.kept) assert.ok(first! >= w.s - EARLY - 1e-6, `${label}: the word sung at ${w.s.toFixed(2)} s shows at ${first!.toFixed(3)} s`);
  });
  for (const b of p.blocks) {
    const whole = s.whole.get(b.index) ?? 0;
    assert.ok(whole >= WHOLE - 1e-6, `${label}: the block from ${b.from.toFixed(2)} s (${b.rows.map(r => r.text).join(' / ')}) is whole for ${whole.toFixed(3)} s`);
  }
};

// ---------------------------------------------------------------------------------------------------------------
// The reading bars

for (const given of LOOKS)
  test(`bloom-pulse ${name(given)}: on every fast case every word is readable within 0.2 s of being sung and never shows 0.4 s early; every block is whole 0.25 s; at 24, 30 and 60 fps`, () => {
    for (const fps of DEMO_FPS)
      for (const [song, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        checkReading(p, lines, fps, sweep(p, lines, fps, manifestOf()), `${fps} fps ${song}`);
      }
  });

test('bloom-pulse: the reading bars fail a plan whose rows all appear with their block, and one that leaves a block whole for under 0.25 s', () => {
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const p = planOf(lines);
  const early: StylePlan = { ...p, blocks: p.blocks.map(b => ({ ...b, rows: b.rows.map(r => ({ ...r, on: b.from })) })) };
  assert.throws(() => checkReading(early, lines, FPS, sweep(early, lines, FPS, manifestOf()), 'early'), /shows at/);
  const fast = SONGS['one-word lines 0.2 s apart'];
  const q = planOf(fast);
  // every word its own block, each row as its word is sung
  const lone: StylePlan = {
    ...q,
    blocks: q.words.map((w, k) => ({ ...q.blocks[0], id: `x${k}`, index: k, from: w.s, to: q.words[k + 1]?.s ?? w.s + 1, fadeOut: 0, swaps: false, rows: [{ ...q.blocks[0].rows[0], words: [k], keys: [false], on: w.s, kept: false, leaves: false, takenAt: Infinity }] })),
  };
  assert.throws(() => checkReading(lone, fast, FPS, sweep(lone, fast, FPS, manifestOf()), 'lone'), /is whole for/);
});

// ---------------------------------------------------------------------------------------------------------------
// The whole demo song, drawn

const DEMO_REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const sweeps = new Map<string, { p: StylePlan; s: Sweep; lines: LyricLine[] }>();
const demoSweep = (given: Record<string, unknown>, fps: number) => {
  const key = `${name(given)} ${fps}`;
  if (!sweeps.has(key)) {
    const lines = demoSong();
    const p = planOf(lines, given, DEMO_REGION, manifestOf(200.5, lines), fps);
    sweeps.set(key, { p, s: sweep(p, lines, fps, manifestOf(200.5, lines)), lines });
  }
  return sweeps.get(key)!;
};

test('bloom-pulse: on the whole demo song (24, 30 and 60 fps, every look) the reading bars hold, the size floor is kept; a replaced block\'s rows are gone (0.05 or less) by GO and a frame after the next block is first drawn, and no frame shows only replaced rows', () => {
  assert.ok(DEMO.length > 150, 'the demo song is there');
  for (const given of LOOKS)
    for (const fps of DEMO_FPS) {
      const { p, s, lines } = demoSweep(given, fps);
      checkReading(p, lines, fps, s, `${fps} fps ${name(given)}`);
      assert.deepEqual(s.late.slice(0, 3), [], `${fps} fps ${name(given)}: old rows stay`);
      assert.deepEqual(s.onlyOld.slice(0, 3), [], `${fps} fps ${name(given)}: only replaced rows show`);
      assert.deepEqual(s.mixed.slice(0, 3), [], `${fps} fps ${name(given)}: rows of two blocks at half strength together`);
      assert.ok(s.oldLongest <= GO + 1 / fps + 1e-6, `${fps} fps ${name(given)}: replaced rows stand ${s.oldLongest.toFixed(3)} s`);
      if (fps === 30 && !Object.keys(given).length) console.log(`replaced rows drawn ${s.oldSeconds.toFixed(2)} s of the song, at most ${s.oldLongest.toFixed(3)} s at a time`);
      for (const b of p.blocks) assert.ok(b.size >= FLOOR * Math.min(DEMO_REGION.width, DEMO_REGION.height) - 1e-6, `a block at ${b.from} s is ${b.size.toFixed(1)} px`);
    }
});

test('bloom-pulse: on the frame the new block\'s first word is drawn the old rows are at 0.4 at most; fix round 1 (old rows fading from full) fails the mixed-stack count', () => {
  for (const fps of DEMO_FPS) {
    const { p, lines, s } = demoSweep({}, fps);
    for (const a of p.blocks.filter(b => b.swaps)) {
      const b = p.blocks[a.index + 1];
      const t = Math.ceil(b.from * fps - 1e-9) / fps;
      for (const r of poseAt(p, t).rows.filter(x => x.block === a.index)) assert.ok(r.alpha <= AT_HANDOVER + 1e-6, `${fps} fps: an old row at ${r.alpha.toFixed(2)} at ${t.toFixed(3)} s`);
    }
    const old = sweep(p, lines, fps, manifestOf(200.5, lines), roundOne(p));
    assert.ok(old.mixedHandovers.size > 20, `${fps} fps: only ${old.mixedHandovers.size} mixed handovers counted at fix round 1`);
    if (fps === 30) console.log(`mixed handovers at 30 fps: fix round 1 ${old.mixedHandovers.size} (${old.mixed.length} frames), now ${s.mixedHandovers.size}`);
  }
});

test('bloom-pulse: the old rows waiting at 0.16 until replaced (before fix round 1) fail both counts: rows staying, and frames of replaced rows only', () => {
  for (const fps of DEMO_FPS) {
    const { p, lines } = demoSweep({}, fps);
    const s = sweep(p, lines, fps, manifestOf(200.5, lines), legacy(p));
    assert.ok(s.late.length > 0, `${fps} fps: the count misses old rows waiting faint`);
    assert.ok(s.oldLongest > 0.5, `${fps} fps: the stand of waiting rows is only ${s.oldLongest.toFixed(2)} s`);
  }
  // word times on the frames: the new row's first frame drawn at nothing leaves only the waiting rows on screen
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const p = planOf(lines);
  assert.ok(sweep(p, lines, 30, manifestOf(), legacy(p)).onlyOld.length > 0, 'the count misses frames of replaced rows only');
  assert.deepEqual(sweep(p, lines, 30, manifestOf()).onlyOld, []);
});

test('bloom-pulse: on the whole demo song swells, turns and key-colour arrivals together come at most 3 times in any second (counted on the drawn frames); a swell rises over several frames', () => {
  for (const given of LOOKS)
    for (const fps of DEMO_FPS) {
      const { s } = demoSweep(given, fps);
      assert.ok(perSecond(s.changes) <= CHANGES, `${fps} fps ${name(given)}: ${perSecond(s.changes)} changes in a second`);
      assert.ok(perSecond(s.keyArrivals) <= CHANGES, `${fps} fps ${name(given)}: ${perSecond(s.keyArrivals)} key arrivals in a second`);
      // no one-frame flash: a swell's rise is spread over several frames
      assert.ok(s.steepest <= 0.5 * (KEY_PEAK - REST) + 1e-6, `${fps} fps ${name(given)}: the glow rises ${s.steepest.toFixed(2)} in a frame`);
      if (!Object.keys(given).length) console.log(`${fps} fps: the glow's largest one-frame rise is ${s.steepest.toFixed(3)} (the turns aside)`);
      assert.ok(s.swellStarts.length > 20, `${fps} fps ${name(given)}: only ${s.swellStarts.length} swells`);
      // on the light picture a beat's swell lifts the glow only a little (it rests near full there), so its drawn rise
      // is found up to half way up: the starts are SWELL_GAP apart less half a rise and the frames' rounding
      for (let k = 1; k < s.swellStarts.length; k++) assert.ok(s.swellStarts[k] - s.swellStarts[k - 1] >= SWELL_GAP - RISE / 2 - 2 / fps, `${fps} fps: swells ${(s.swellStarts[k] - s.swellStarts[k - 1]).toFixed(2)} s apart`);
    }
  // a need test: a swell on every beat, the picture turning on every one too, breaks the count
  const { p, lines } = demoSweep({}, 30);
  const busy: StylePlan = { ...p, swells: beatsOf(0.3).map(b => ({ t: b.t, peak: BEAT_PEAK })) };
  assert.ok(perSecond(sweep(busy, lines, 30, manifestOf(200.5, lines), undefined, 15, 50).changes) > CHANGES, 'the count misses a swell on every beat');
});

test('bloom-pulse: on the whole demo song the letters keep their edge on the glow at its full alpha (contrast 1.8 or more beside it), the white glow too; an uncapped white glow fails; the ring reads at rest on the turned picture', () => {
  for (const given of LOOKS)
    for (const fps of [30]) {
      const { s } = demoSweep(given, fps);
      assert.deepEqual(s.lowContrast.slice(0, 3), [], `${name(given)}: the letters lose their edge`);
    }
  const { p, lines } = demoSweep(WHITE, 30);
  assert.ok(p.caps.plain < 1, 'the white glow is not capped');
  const uncapped: StylePlan = { ...p, caps: { plain: 1, turned: 1 } };
  assert.ok(sweep(uncapped, lines, 30, manifestOf(200.5, lines), undefined, 15, 50).lowContrast.length > 0, 'the count misses a white glow drowning white letters');
  // the hot glow (the default): a beat's swell reaches its peak on the dark picture, a marked word's is lowered to the
  // cap there; on the turned picture nothing is lowered
  const cap = glowCap(settle({}), false);
  assert.ok(cap >= BEAT_PEAK && cap < KEY_PEAK, `the plain cap is ${cap.toFixed(3)}`);
  assert.equal(glowCap(settle({}), true), 1);
  // on the turned picture the ring rests strong and wide on every frame; one that rests as on the dark picture fails
  for (const fps of DEMO_FPS) assert.deepEqual(demoSweep({}, fps).s.faintRing.slice(0, 3), [], `${fps} fps: a faint ring on the light picture`);
  const { p: d, lines: dl } = demoSweep({}, 30);
  const asDark = (t: number): Pose => {
    const pose = poseAt(d, t);
    return pose.glow && pose.turned ? { ...pose, glow: { ...pose.glow, strength: Math.min(glowAt(d, t, false), d.caps.turned), blur: pose.glow.blur / LIGHT_BLUR } } : pose;
  };
  assert.ok(sweep(d, dl, 30, manifestOf(200.5, dl), asDark).faintRing.length > 0, 'the count misses a ring as faint as on the dark picture');
});

test('bloom-pulse: on the light picture the pulse reads: a beat\'s swell draws at least 0.6 of a dark one\'s (strength × width), the ring widens 1.35× on a beat and 1.6× on a key swell, a key swell is the biggest in both; steps stay small away from turns and the turn\'s step is bounded; fix round 1\'s light swell fails', () => {
  for (const fps of DEMO_FPS) {
    const { p, s } = demoSweep({}, fps);
    const z = swellSizes(p, fps);
    for (const k of ['dark beat', 'dark key', 'light beat', 'light key']) assert.ok(z[k]?.size.length >= 5, `${fps} fps: ${z[k]?.size.length ?? 0} ${k} swells`);
    const m = (k: string) => median(z[k].size);
    assert.ok(m('light beat') >= 0.6 * m('dark beat'), `${fps} fps: a light beat draws ${m('light beat').toFixed(3)} against ${m('dark beat').toFixed(3)}`);
    assert.ok(m('dark key') > m('dark beat') && m('light key') > m('light beat'), `${fps} fps: a key swell is not the biggest`);
    assert.ok(median(z['light beat'].widen) >= 1.35 && median(z['light key'].widen) >= 1.6, `${fps} fps: the ring widens ${median(z['light beat'].widen).toFixed(2)} / ${median(z['light key'].widen).toFixed(2)}`);
    assert.ok(s.strengthStep <= 0.272 + 1e-6 && s.widthStep <= 0.272 + 1e-6, `${fps} fps: one-frame steps ${s.strengthStep.toFixed(3)} / ${s.widthStep.toFixed(3)}`);
    assert.ok(s.turnStep <= 0.55, `${fps} fps: the glow steps ${s.turnStep.toFixed(3)} on a turn's frame`);
    console.log(
      `${fps} fps: swell sizes (median strength × width) dark beat ${m('dark beat').toFixed(3)}, dark key ${m('dark key').toFixed(3)}, light beat ${m('light beat').toFixed(3)}, light key ${m('light key').toFixed(3)}; widening light beat ${median(z['light beat'].widen).toFixed(2)}× (min ${Math.min(...z['light beat'].widen).toFixed(2)}), light key ${median(z['light key'].widen).toFixed(2)}× (min ${Math.min(...z['light key'].widen).toFixed(2)}), dark beat ${median(z['dark beat'].widen).toFixed(2)}×; steps away from turns: strength ${s.strengthStep.toFixed(3)}, width ${s.widthStep.toFixed(3)}; on a turn's frame ${s.turnStep.toFixed(3)}`,
    );
    const old = swellSizes(p, fps, roundOneLight(p));
    assert.ok(median(old['light beat'].size) < 0.6 * median(old['dark beat'].size), `${fps} fps: fix round 1's light beat passes (${median(old['light beat'].size).toFixed(3)})`);
    if (fps === 30) console.log(`fix round 1 at 30 fps: light beat ${median(old['light beat'].size).toFixed(3)}, light key ${median(old['light key'].size).toFixed(3)}, widening ${median(old['light beat'].widen).toFixed(2)}× / ${median(old['light key'].widen).toFixed(2)}×`);
  }
});

test('bloom-pulse: on the whole demo song the picture turns at most once a second (calm), the letters turn with it, and it is never turned outside the lines', () => {
  for (const given of LOOKS)
    for (const fps of DEMO_FPS) {
      const { p, s } = demoSweep(given, fps);
      assert.deepEqual(s.disagree.slice(0, 3), [], `${fps} fps ${name(given)}: the letters and the picture disagree`);
      const gap = settle(optionsOf(given)).invert === 'calm' ? TURN_GAP : 0.34;
      for (let k = 1; k < p.turns.length; k++) assert.ok(p.turns[k].t - p.turns[k - 1].t >= gap - 1e-6, `${name(given)}: turns ${(p.turns[k].t - p.turns[k - 1].t).toFixed(2)} s apart`);
    }
  const calm = demoSweep({}, 30).p;
  assert.ok(calm.turns.length >= 20, `the picture turns only ${calm.turns.length} times over the song`);
  assert.equal(demoSweep(WHITE, 30).p.turns.length, 0);
});

// ---------------------------------------------------------------------------------------------------------------
// The picture across parts

/** The demo song's sections, as the demo has them. */
const SECTIONS = [
  ['intro', 0, 15.589],
  ['verse', 15.589, 47.563],
  ['chorus', 47.563, 63.99],
  ['chant', 63.99, 77.5],
  ['verse', 77.5, 111.6],
  ['chorus', 111.6, 128],
  ['chant', 128, 141.6],
  ['bridge', 141.6, 161.6],
  ['chorus', 161.6, 178],
  ['chant', 178, 191.5],
  ['outro', 191.5, 200.5],
].map(([label, from, to]) => ({ label, from, to }));

test('bloom-pulse: through scorePicture with a split score the picture starts as it is and is back as it is at every handover between parts; a part never draws past the next part line less 0.2 s and a frame', () => {
  const lines = demoSong();
  for (const [score, label] of [
    [{ default: 'bloom-pulse', chant: 'other', intro: 'other' }, 'chants to another style'],
    [{ default: 'other', chorus: ['bloom-pulse', BEATS] }, 'choruses only, on the beat'],
    [{ default: ['bloom-pulse', {}], verse: ['bloom-pulse-b', BEATS] }, 'two settings of the style'],
  ] as const) {
    const manifest = { ...manifestOf(200.5, lines), sections: SECTIONS } as unknown as Manifest;
    const style = { defaults: DEFAULTS, picture: (ls: LyricLine[], options: unknown, m: Manifest) => pictureOf(ls, optionsOf(options), m) };
    const styles = { 'bloom-pulse': style, 'bloom-pulse-b': style, other: { defaults: {} } };
    const want = scorePicture(lines, score as never, manifest, styles as never);
    const parts = splitByScore(lines, SECTIONS as never, score as never, Object.keys(styles));
    const partOf = new Map<string, number>();
    parts.forEach((part, i) => part.lines.forEach(l => partOf.set(l.id, i)));
    const sorted = [...lines].sort((a, b) => a.start - b.start);
    let turned = 0;
    for (const t of frames(0, 200.5, 30)) if (want(t) === 'light') turned++;
    assert.ok(turned > 0, `${label}: the picture never turns`);
    for (let i = 1; i < sorted.length; i++) {
      if (partOf.get(sorted[i].id) === partOf.get(sorted[i - 1].id)) continue;
      // a handover between parts: as it is just before the outgoing part's last line ends and as the next one starts
      const a = sorted[i - 1];
      const b = sorted[i];
      for (const t of [a.end - 0.25, a.end - 0.01, b.start, b.start + 0.1]) assert.equal(want(t) as PictureWant, null, `${label}: turned at ${t.toFixed(2)} s, at the handover from ${a.id} to ${b.id}`);
    }
    // each part of this style, planned on its own: gone before the next line of another part, less 0.2 s and a frame
    for (const part of parts.filter(x => x.id !== 'other')) {
      const p = planOf(part.lines, part.options, DEMO_REGION, manifest, 30);
      const mine = new Set(part.lines.map(l => l.id));
      for (const b of p.blocks) {
        const lastLine = sorted.find(l => l.id === b.lineIds[b.lineIds.length - 1])!;
        const after = sorted.find(l => l.start > lastLine.start + 1e-9);
        if (!after || mine.has(after.id)) continue;
        const bound = after.start - 0.2 - 1 / 30;
        const readBy = Math.max(...b.rows.map(r => r.on)) + 0.06 + WHOLE + 1 / 30;
        assert.ok(b.to <= bound + 1e-6 || b.to <= readBy + 1e-6, `${label}: a block drawn until ${b.to.toFixed(2)} s, past ${bound.toFixed(2)}`);
        for (const t of frames(after.start, after.end)) assert.deepEqual(boxesAt(p, t), [], `${label}: drawn at ${t.toFixed(2)} s over another part's line`);
      }
    }
  }
});

test("bloom-pulse: a part's last block is gone before the next line of another part, less 0.2 s and a frame (three room sizes); with an empty manifest.lyrics it holds", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + 0.2;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'bloom-pulse', chorus: 'other' } as never, ['bloom-pulse', 'other']);
      const mine = parts.find(x => x.id === 'bloom-pulse')!;
      const p = planOf(mine.lines, given, REGION, manifestOf(20, lines));
      const b = p.blocks.find(x => x.lineIds.includes('v1'))!;
      const bound = chorus - 0.2 - 1 / FPS;
      assert.ok(b.to <= bound + 1e-6, `room ${room} ${name(given)}: drawn until ${b.to.toFixed(2)} s, past ${bound.toFixed(2)}`);
      for (const t of frames(chorus, chorus + 1.2)) assert.deepEqual(boxesAt(p, t), [], `room ${room}: drawn at ${t.toFixed(2)} s`);
      const free = planOf(mine.lines, given, REGION, manifestOf(20));
      assert.ok(free.blocks.find(x => x.lineIds.includes('v1'))!.to > bound);
      // the picture is back as it is before the other part's line
      const want = pictureOf(mine.lines, optionsOf(given), manifestOf(20, lines));
      for (const t of frames(sung, chorus + 1.2)) assert.equal(want(t) as PictureWant, null, `room ${room}: turned at ${t.toFixed(2)} s`);
    }
});

// ---------------------------------------------------------------------------------------------------------------
// The swap in place

test('bloom-pulse: in a chant that changes one word only that row swaps: the other rows stay where they are, the same; the swapped word takes the key colour and the biggest swell', () => {
  const lines = swapChant();
  const p = planOf(lines);
  assert.equal(p.blocks.length, 8, p.blocks.map(b => b.rows.map(r => r.text).join('/')).join(' | '));
  for (let k = 1; k < p.blocks.length; k++) {
    const [a, b] = [p.blocks[k - 1], p.blocks[k]];
    assert.ok(a.swaps, `block ${k - 1} hands over in place`);
    assert.equal(b.rows.length, 4);
    b.rows.forEach((r, q) => {
      assert.equal(r.y, a.rows[q].y, 'the rows keep their places');
      assert.equal(r.kept, q < 3, `row ${q} of block ${k}: kept ${r.kept}`);
    });
    // at the handover the three kept rows show at full strength, the old word fades out over GO
    const at = poseAt(p, b.from + 0.1);
    assert.deepEqual(
      at.rows.filter(r => r.alpha >= 0.5).map(r => r.text),
      b.rows.slice(0, 3).map(r => r.text),
    );
    assert.ok(at.rows.some(r => r.block === a.index && r.row === 3 && r.ghost && r.alpha < 0.5), 'the old word is going');
    assert.ok(!poseAt(p, b.from + GO + 0.01).rows.some(r => r.block === a.index), 'the old word is gone after GO');
    const pose = poseAt(p, b.rows[3].on + 0.1);
    assert.deepEqual(
      pose.rows.filter(r => r.alpha >= 0.5).map(r => r.text),
      b.rows.map(r => r.text),
    );
    const last = pose.rows.find(r => r.row === 3 && r.block === b.index)!;
    assert.ok(last.words[0].key, 'the swapped word is in the key colour');
  }
  // the swapped word lands with the biggest swell, at least on the first and every other one the cap allows
  const keySwells = p.swells.filter(s => s.peak === KEY_PEAK);
  assert.ok(keySwells.length >= 4, `${keySwells.length} key swells`);
  for (const s of keySwells) assert.ok(p.blocks.some(b => Math.abs(b.rows[3].on - s.t) < 1e-6));
  // swap off: nothing kept, the old block gone at once
  const off = planOf(lines, { swap: false });
  for (const b of off.blocks) for (const r of b.rows) assert.equal(r.kept, false);
  for (let k = 1; k < off.blocks.length; k++) {
    const pose = poseAt(off, off.blocks[k].from + 0.02);
    assert.ok(pose.rows.every(r => r.block === k), 'swap off: the old block is gone as the new one lands');
  }
});

test('bloom-pulse: at an ordinary handover the old rows fade out over GO from the new block\'s first word, none waiting faint, each gone as the new row takes its place; the glow lights only the new rows', () => {
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const p = planOf(lines);
  const swapping = p.blocks.filter(b => b.swaps);
  assert.ok(swapping.length >= 3, `${swapping.length} handovers in place`);
  for (const a of swapping) {
    const b = p.blocks[a.index + 1];
    const pose = poseAt(p, b.from + 0.01);
    for (const r of pose.rows.filter(x => x.block === a.index)) assert.ok(r.ghost && r.alpha < 1, `an old row at ${r.alpha} as the new block lands`);
    assert.ok(pose.rows.some(x => x.block === b.index), 'the new block is drawn from its first word');
    assert.ok(!poseAt(p, b.from + GO + 0.001).rows.some(x => x.block === a.index), 'an old row stays past GO');
    // a hard swap: an old row is gone on the frame the new row in its place first shows
    a.rows.forEach((r, q) => {
      if (!r.leaves) return;
      const at = poseAt(p, b.rows[q].on + 1e-6);
      assert.ok(!at.rows.some(x => x.block === a.index && x.row === q), `two words cross-fade in row ${q}`);
    });
    // the glow lights only the new rows
    assert.ok(pose.glow, 'no glow at the handover');
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Emphasis, glow, edge cases

test('bloom-pulse: only a marked word takes the key colour, at most 3 key arrivals a second; a swell for a marked word is the biggest', () => {
  for (const [song, lines] of [...Object.entries(SONGS), ['the demo song', demoSong()] as const]) {
    const p = planOf(lines, {}, REGION, manifestOf(220, lines));
    for (const b of p.blocks)
      for (const r of b.rows)
        r.keys.forEach((k, i) => {
          if (k) assert.ok(p.words[r.words[i]].hero, `${song}: an unmarked word takes the key colour`);
        });
    assert.ok(perSecond(p.keyArrivals) <= CHANGES, `${song}: ${perSecond(p.keyArrivals)} key arrivals in a second`);
    for (const s of p.swells) assert.ok(s.peak === (p.keyArrivals.some(t => Math.abs(t - s.t) < 1e-9) ? KEY_PEAK : BEAT_PEAK));
  }
});

test('bloom-pulse: edge cases: a one-word line, a 12-word line at 0.3 s a word, 300 × 200, no beats, no word times, a part of one line, beats at 200 bpm', () => {
  const small: Region = { x: 810, y: 440, width: 300, height: 200 };
  for (const given of LOOKS) {
    // a one-word line
    const one = planOf([line('a', 'hold', 2, 3, [2])], given);
    assert.equal(boxesAt(one, 2.5)[0]?.text, 'HOLD');
    // a 12-word line at 0.3 s a word, in 300 × 200: blocks of at most 4 rows, every word shown, nothing outside
    const long = SONGS['a 12-word line at 0.3 s a word'];
    const p = planOf(long, given, small);
    for (const b of p.blocks) assert.ok(b.rows.length <= 4 && b.size >= FLOOR * 200 - 1e-6, `${b.rows.length} rows at ${b.size.toFixed(1)} px`);
    checkReading(p, long, 30, sweep(p, long, 30, manifestOf()), `${name(given)} 12 words in 300 × 200`);
    for (const t of frames(0, endOf(long)))
      for (const bx of boxesAt(p, t)) assert.ok(bx.x >= small.x && bx.y >= small.y && bx.x + bx.w <= small.x + small.width + 1e-6 && bx.y + bx.h <= small.y + small.height + 1e-6);
    // no beats: the glow still swells (on the sung lines), the picture still turns calmly on marked words
    const verse = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
    const nb = planOf(verse, given, REGION, manifestOf(30, [], []));
    assert.ok(nb.swells.length >= 3, `${name(given)}: ${nb.swells.length} swells with no beats`);
    checkReading(nb, verse, 30, sweep(nb, verse, 30, manifestOf(30, [], [])), `${name(given)} no beats`);
    // no word times: every line still shows
    const bare = verse.map(l => ({ ...l, words: [] }));
    const nt = planOf(bare, given);
    for (const l of bare) assert.ok(boxesAt(nt, (l.start + l.end) / 2).length, `${name(given)}: nothing at the middle of ${l.id}`);
    // a part of one line
    const solo = planOf([verse[3]], given, REGION, manifestOf(30, verse));
    assert.equal(solo.blocks.length, 1);
    // beats at 200 bpm: swells at least SWELL_GAP apart, the changes within the cap
    const fast = planOf(SONGS['a fast verse (words 0.2 to 0.4 s apart)'], given, REGION, manifestOf(30, [], beatsOf(0.3)));
    for (let k = 1; k < fast.swells.length; k++) assert.ok(fast.swells[k].t - fast.swells[k - 1].t >= SWELL_GAP - 1e-6);
    const fs = sweep(fast, SONGS['a fast verse (words 0.2 to 0.4 s apart)'], 30, manifestOf(30, [], beatsOf(0.3)));
    assert.ok(perSecond(fs.changes) <= CHANGES, `${name(given)} 200 bpm: ${perSecond(fs.changes)} changes in a second`);
  }
});

test('bloom-pulse: the busiest frame of the demo song draws few elements; the looks give different plans; the same lines give the same plan', () => {
  const { s } = demoSweep({}, 30);
  console.log(`busiest frame of the demo song: ${s.most} page elements (one filter)`);
  assert.ok(s.most <= 32, `${s.most} elements on one frame`);
  const lines = demoSong();
  const shapes = LOOKS.map(g => JSON.stringify(planOf(lines, g, DEMO_REGION, manifestOf(200.5, lines)).turns.length + ':' + planOf(lines, g, DEMO_REGION, manifestOf(200.5, lines)).blocks.map(b => b.size.toFixed(0)).join(',')));
  assert.equal(new Set(shapes).size, LOOKS.length, 'the looks give the same plan');
  assert.deepEqual(JSON.stringify(planOf(lines)), JSON.stringify(planOf(lines)));
  assert.ok(parseColour('#abc') && !parseColour('nope'));
});
