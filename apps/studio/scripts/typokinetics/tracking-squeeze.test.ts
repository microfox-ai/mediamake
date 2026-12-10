// tracking-squeeze's tests: the conformance tests every style passes, then the style's own, read from what is drawn.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/tracking-squeeze/options.ts';
import {
  boxesAt,
  coloursOf,
  DRIFT_PX,
  FLOOR,
  KEY_CHANGES,
  MARGIN,
  plan,
  poseAt,
  READABLE,
  STEP,
  trailAt,
  trusted,
  unitPose,
  WHOLE,
  type Drawn,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/tracking-squeeze/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: the default (881c02b640e7, spaced capitals closing up, a key word's giant gradient initial sliding
// in); the outline letter that slides across the word and pushes the others aside, tall condensed capitals (99e10a23974b);
// the outline word with a filled echo trailing its letters (e0a39a5eaaa3); and the plain close-up with no initial in the
// third face
const VARIANTS = [
  { look: 'slide', font: 'Oswald', initial: false, tracking: { start: 0.7 } },
  { look: 'echo', initial: false },
  { initial: false, font: 'Bebas Neue' },
];
conform('tracking-squeeze', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const F = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const manifestOf = (duration = 60, lyrics: LyricLine[] = []) =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each word sung until the next), or spread evenly when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);

const mine = (p: StylePlan, u: Unit, t: number) => poseAt(p, t).filter(d => d.unit === u.id);
/** The widest space between two neighbouring letters of one word as drawn, in ems of the unit's size. */
const widestGap = (u: Unit, ds: Drawn[]) => {
  let gap = 0;
  for (let i = 1; i < ds.length; i++) {
    const [a, b] = [ds[i - 1], ds[i]];
    if (a.word !== b.word || u.pieces[a.piece].row !== u.pieces[b.piece].row) continue;
    gap = Math.max(gap, (b.x - (a.x + a.w)) / u.size);
  }
  return gap;
};
/** A unit is whole at t: every piece drawn at full strength, its letters at rest (no closer than READABLE apart), nothing sliding. */
const isWhole = (p: StylePlan, u: Unit, t: number) => {
  const ds = mine(p, u, t);
  return ds.length === u.pieces.length && ds.every(d => d.opacity >= 0.9 && d.settled) && widestGap(u, ds) <= p.o.tracking.rest + 1e-6;
};
/** When a word of a unit is first readable: its pieces at full strength, its letters no more than READABLE em apart. */
const readyAt = (p: StylePlan, u: Unit, k: number) =>
  frames(Math.max(0, u.start - 0.1), u.gone + 0.1).find(t => {
    const ds = mine(p, u, t).filter(d => d.word === k);
    return ds.length === u.pieces.filter(pc => pc.word === k).length && ds.every(d => d.opacity >= 0.9) && widestGap(u, ds) <= READABLE + 1e-6 && isWhole(p, u, t);
  }) ?? Infinity;
/** When a unit is first drawn, and how long it stands whole (from what is drawn, frame by frame). */
const measured = (p: StylePlan, u: Unit) => {
  let first: number | undefined;
  let wholeFrom: number | undefined;
  let wholeFor = 0;
  for (const t of frames(Math.max(0, u.start - 0.3), u.gone + 0.2)) {
    if (first === undefined && mine(p, u, t).length) first = t;
    if (isWhole(p, u, t)) {
      wholeFrom ??= t;
      wholeFor += F;
    }
  }
  return { first: first ?? Infinity, wholeFrom: wholeFrom ?? Infinity, wholeFor };
};
const drawnUnits = (p: StylePlan, t: number) => [...new Set(poseAt(p, t).map(d => d.unit))];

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
  'a word every 0.15 s': run(3, 10, 0.15, 0.15),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
};

/** Verse 1 of the demo song (15.5-47.6 s): each line's start, end, word times and marked words; the words are stand-ins. */
const VERSE: [number, number, number[], number[]][] = [[16.04,16.56,[16.04,16.4],[0]],[16.56,17.04,[16.56,16.84],[0]],[17.04,17.82,[17.04,17.34,17.44,17.52],[0]],[18.04,18.84,[18.04,18.26,18.54],[0,2]],[18.84,19.83,[18.84,18.92,19.04,19.34,19.42,19.56],[5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[3]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[4]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[1,4]],[22.86,23.98,[22.86,22.96,23.26,23.4],[2,3]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[1]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[2]],[26.04,26.82,[26.04,26.46],[0]],[26.82,27.88,[26.82,26.9,27,27.22,27.4,27.5],[2]],[27.88,28.32,[27.88],[0]],[28.32,28.94,[28.32,28.44,28.57],[1,2]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[1]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[3]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[5]],[31.84,32.84,[31.84,31.94,32.2,32.54],[2,3]],[32.84,33.34,[32.84,32.9,33.08],[2]],[33.34,33.88,[33.34,33.4,33.5],[2]],[33.88,34.86,[33.88,34.04,34.34,34.47],[1,3]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[5]],[36.04,36.83,[36.04,36.34],[0,1]],[36.83,37.94,[36.83,37.04,37.59],[1]],[37.94,38.83,[37.94,38.2,38.46],[0,1]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[1,4]],[39.83,40.72,[39.83,39.96,40.28,40.4],[3]],[40.72,41.94,[40.72,40.94,41.08,41.45],[2]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[4]],[42.78,43.79,[42.78,42.92,43.02,43.28,43.4,43.5],[5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[1,3]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[4]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[4,5]],[46.71,47.82,[46.71,46.9,47.02,47.2],[3]]];
const verse = (): LyricLine[] =>
  VERSE.map(([start, end, times, marks], i) => {
    const texts = times.map((_, k) => ['we', 'run', 'before', 'thunder', 'on', 'a', 'night', 'glow'][(i + k) % 8]);
    return line(`d${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '));
  });
/** The whole demo song (168 lines): each line's start, end, word times and marked words, as VERSE; the words are stand-ins. */
const SONG: [number, number, number[], number[]][] = [[0.02,1.21,[0.02,0.7],[0]],[2.04,3.05,[2.04,2.66],[0]],[4.04,4.88,[4.04,4.66],[0]],[6.02,6.74,[6.02,6.64],[0]],[8.0,9.07,[8.0,8.68],[0]],[9.78,10.95,[9.78,10.66],[0]],[12.03,12.95,[12.03,12.68],[0]],[13.78,16.04,[13.78,14.0,14.56],[2]],[16.04,16.56,[16.04,16.4],[0]],[16.56,17.04,[16.56,16.84],[0]],[17.04,17.82,[17.04,17.34,17.44,17.52],[0]],[18.04,18.84,[18.04,18.26,18.54],[0,2]],[18.84,19.82,[18.84,18.92,19.04,19.34,19.42,19.56],[5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[3]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[4]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[1,4]],[22.86,23.98,[22.86,22.96,23.26,23.4],[2,3]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[1]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[2]],[26.04,26.82,[26.04,26.46],[0]],[26.82,27.88,[26.82,26.9,27.0,27.22,27.4,27.5],[2]],[27.88,28.32,[27.88],[0]],[28.32,28.94,[28.32,28.44,28.57],[1,2]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[1]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[3]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[5]],[31.84,32.84,[31.84,31.94,32.2,32.54],[2,3]],[32.84,33.34,[32.84,32.9,33.08],[2]],[33.34,33.88,[33.34,33.4,33.5],[2]],[33.88,34.86,[33.88,34.04,34.34,34.47],[1,3]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[5]],[36.04,36.83,[36.04,36.34],[0,1]],[36.83,37.94,[36.83,37.04,37.59],[1]],[37.94,38.83,[37.94,38.2,38.46],[0,1]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[1,4]],[39.83,40.72,[39.83,39.96,40.28,40.4],[3]],[40.72,41.94,[40.72,40.94,41.08,41.45],[2]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[4]],[42.78,43.78,[42.78,42.92,43.02,43.28,43.4,43.5],[5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[1,3]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[4]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[4,5]],[46.71,47.82,[46.71,46.9,47.02,47.2],[3]],[47.82,48.84,[47.82,48.0,48.54],[2]],[48.84,49.82,[48.84,49.01,49.54],[2]],[49.82,50.82,[49.82,49.98,50.46],[2]],[50.82,52.06,[50.82,50.94,51.04,51.56],[3]],[52.06,52.82,[52.06,52.16,52.44,52.54],[3]],[52.82,53.94,[52.82,52.94,53.04,53.34,53.54],[2,4]],[53.94,54.86,[53.94,54.1,54.42],[1,2]],[54.86,55.78,[54.86,54.94,55.0,55.44,55.66],[3,4]],[55.78,56.84,[55.78,56.0,56.54],[2]],[56.84,57.82,[56.84,57.01,57.56],[2]],[57.82,58.82,[57.82,57.98,58.45],[2]],[58.82,60.02,[58.82,58.94,59.04,59.54],[3]],[60.14,60.82,[60.14,60.3,60.44,60.54],[3]],[60.82,61.92,[60.82,60.92,61.04,61.32,61.56],[2,4]],[61.92,62.86,[61.92,62.09,62.32],[1,2]],[62.86,63.84,[62.86,62.94,63.09,63.44,63.66],[3,4]],[64.02,64.81,[64.02,64.65],[0]],[66.03,66.8,[66.03,66.65],[0]],[68.04,68.78,[68.04,68.66],[0]],[70.02,70.72,[70.02,70.64],[0]],[72.04,72.8,[72.04,72.64],[0]],[74.02,74.81,[74.02,74.68],[0]],[76.03,76.74,[76.03,76.66],[0]],[77.76,79.75,[77.76,78.02,78.54],[2]],[79.75,80.84,[79.75,80.56],[0,1]],[80.84,81.94,[80.84,80.94,81.08,81.52],[2]],[81.94,82.84,[81.94,82.04,82.3,82.42,82.52],[4]],[82.84,83.86,[82.84,82.94,83.02,83.2,83.38,83.47],[5]],[83.86,84.84,[83.86,84.28,84.44,84.5],[0,3]],[84.84,85.9,[84.84,84.95,85.0,85.33,85.54],[2]],[85.9,86.92,[85.9,86.02,86.22,86.3,86.5],[4]],[86.92,87.75,[86.92,87.04,87.34,87.47],[1,3]],[87.75,88.78,[87.75,88.26,88.66],[0]],[88.78,89.92,[88.78,88.92,89.0,89.34,89.44,89.54],[2]],[89.92,90.74,[89.92,90.0,90.3,90.44,90.48],[4]],[90.74,91.92,[90.74,90.94,91.02,91.28,91.4],[4]],[91.92,92.8,[91.92,92.02,92.22,92.42,92.5],[1]],[92.8,93.92,[92.8,92.92,93.02,93.34,93.42,93.54],[2]],[93.92,95.06,[93.92,94.04,94.21,94.4,94.5],[1]],[95.06,95.66,[95.06,95.32,95.4],[0,2]],[95.66,96.82,[95.66,95.76,96.08,96.34,96.58],[2,3,4]],[96.82,97.81,[96.82,96.95,97.02,97.2,97.52],[2]],[97.81,98.84,[97.81,98.02,98.26,98.42,98.5],[1,2]],[98.84,99.62,[98.84,98.94,99.04,99.28],[2,3]],[99.88,100.82,[99.88,99.98,100.22,100.45],[1,2]],[100.82,101.75,[100.82,100.92,101.04,101.18,101.4],[2,4]],[101.75,102.62,[101.75,101.86,101.97,102.32,102.42],[2,4]],[102.72,103.76,[102.72,102.92,103.04,103.22,103.32,103.44],[3,4,5]],[103.76,104.78,[103.76,103.85,104.06,104.22,104.33,104.52],[2]],[104.78,105.82,[104.78,104.92,105.02,105.2,105.52],[2]],[105.82,106.84,[105.82,105.92,106.02,106.28,106.42],[2]],[106.84,107.78,[106.84,106.95,107.32,107.42,107.54],[4]],[107.78,108.84,[107.78,107.92,108.02,108.28,108.42],[2]],[108.84,109.84,[108.84,109.04,109.32,109.44],[1]],[109.84,110.8,[109.84,109.9,110.07,110.44,110.57],[2]],[110.8,111.28,[110.8,110.9],[1]],[111.28,111.84,[111.28,111.38,111.48],[2]],[111.84,112.82,[111.84,112.0,112.34],[2]],[112.82,113.82,[112.82,113.0,113.34],[2]],[113.82,114.8,[113.82,114.0,114.45],[2]],[114.8,115.92,[114.8,114.94,115.04,115.57],[3]],[116.07,116.82,[116.07,116.17,116.44,116.54],[3]],[116.82,117.92,[116.82,116.94,117.04,117.34,117.56],[2,4]],[117.92,118.86,[117.92,118.08,118.44],[1,2]],[118.86,119.78,[118.86,118.96,119.06,119.44,119.64],[3,4]],[119.78,120.84,[119.78,120.0,120.52],[2]],[120.84,121.82,[120.84,121.0,121.54],[2]],[121.82,122.8,[121.82,122.0,122.44],[2]],[122.8,123.92,[122.8,122.94,123.04,123.52],[3]],[124.06,124.8,[124.06,124.12,124.44,124.56],[3]],[124.8,125.92,[124.8,124.94,125.04,125.44,125.56],[2,4]],[125.92,126.84,[125.92,126.09,126.31],[1,2]],[126.84,127.88,[126.84,126.96,127.06,127.44,127.66],[3,4]],[128.0,129.07,[128.0,128.68],[0]],[130.0,131.08,[130.0,130.68],[0]],[131.94,133.08,[131.94,132.68],[0]],[134.02,135.07,[134.02,134.68],[0]],[136.04,137.07,[136.04,136.74],[0]],[137.99,138.68,[137.99,138.54],[0]],[139.79,140.69,[139.79,140.05],[0]],[141.8,143.9,[141.8,142.04,142.5],[2]],[143.9,144.8,[143.9,143.96,144.02,144.36,144.47,144.58],[2]],[144.8,145.85,[144.8,144.9,145.0,145.34,145.46,145.58],[2]],[145.85,146.84,[145.85,145.92,146.08,146.34,146.42,146.52],[2]],[146.84,147.8,[146.84,146.94,147.04,147.31,147.4,147.5],[2]],[147.8,148.36,[147.8,147.94,148.04],[1,2]],[148.36,148.88,[148.36,148.46],[0,1]],[148.88,149.35,[148.88,149.06],[0,1]],[149.35,149.86,[149.35,149.6],[0,1]],[149.86,150.84,[149.86,149.92,150.06,150.34,150.42,150.56],[5]],[150.84,151.84,[150.84,150.96,151.04,151.2,151.3,151.52],[2,5]],[151.84,152.84,[151.84,151.92,152.06,152.2,152.3,152.56],[5]],[152.84,153.82,[152.84,152.9,153.06,153.2,153.3,153.42],[5]],[153.82,154.84,[153.82,153.92,154.04,154.35,154.54],[2,3]],[154.84,155.73,[154.84,154.9,155.0,155.23],[2,3]],[155.73,156.94,[155.73,156.0,156.3,156.4,156.5],[1,4]],[156.94,157.92,[156.94,157.04,157.3,157.4,157.5],[1,4]],[157.92,158.86,[157.92,158.06,158.33],[1,2]],[158.86,159.33,[158.86,158.94,159.1],[2]],[159.33,160.33,[159.33,159.96,160.08],[0,1,2]],[161.84,162.84,[161.84,162.02,162.52],[2]],[162.84,163.84,[162.84,163.01,163.54],[2]],[163.84,164.8,[163.84,163.98,164.44],[2]],[164.8,166.06,[164.8,164.94,165.04,165.54],[3]],[166.06,166.82,[166.06,166.16,166.44,166.54],[3]],[166.82,167.94,[166.82,166.92,167.04,167.42,167.54],[2,4]],[167.94,168.86,[167.94,168.08,168.32],[1,2]],[168.86,169.78,[168.86,168.96,169.06,169.47,169.64],[3,4]],[169.78,170.82,[169.78,170.0,170.54],[2]],[170.82,171.82,[170.82,171.02,171.56],[2]],[171.82,172.82,[171.82,171.98,172.44],[2]],[172.82,173.97,[172.82,172.94,173.04,173.54],[3]],[174.08,174.82,[174.08,174.18,174.44,174.54],[3]],[174.82,175.97,[174.82,174.94,175.04,175.42,175.54],[2,4]],[175.97,176.86,[175.97,176.06,176.32],[1,2]],[176.86,177.88,[176.86,176.96,177.06,177.47,177.66],[3,4]],[178.02,179.07,[178.02,178.68],[0]],[180.04,181.07,[180.04,180.7],[0]],[182.04,182.94,[182.04,182.64],[0]],[184.04,184.81,[184.04,184.62],[0]],[186.0,187.07,[186.0,186.7],[0]],[188.02,189.07,[188.02,188.7],[0]],[190.05,190.94,[190.05,190.64],[0]],[191.76,198.53,[191.76,192.02,192.48],[2]],[199.56,200.49,[199.56,199.8,200.04],[0,1,2]]];
const song = (): LyricLine[] =>
  SONG.map(([start, end, times, marks], i) => {
    const texts = times.map((_, k) => ['we', 'run', 'before', 'thunder', 'on', 'a', 'night', 'glow'][(i + k) % 8]);
    return line(`s${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '));
  });
const ALL_SONGS: Record<string, LyricLine[]> = { ...SONGS, 'the demo verse': verse() };

for (const given of LOOKS)
  for (const [name, lines] of Object.entries(ALL_SONGS))
    test(`tracking-squeeze (${JSON.stringify(given)}): ${name}: every unit drawn within 0.2 s of its first word, each word readable by 0.2 s after it is sung, whole 0.25 s, one unit at a time`, () => {
      const p = planOf(lines, given);
      const shown = new Set(p.units.flatMap(u => u.words.map(w => `${w.sung}`)));
      for (const l of lines) for (const w of l.words ?? []) assert.ok(shown.has(`${w.start}`), `${name}: the word sung at ${w.start} is never drawn`);
      const late: number[] = [];
      for (const u of p.units) {
        const m = measured(p, u);
        const lateness = m.first - u.words[0].sung;
        late.push(lateness);
        assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `unit "${u.words.map(w => w.text).join(' ')}" first drawn ${lateness.toFixed(3)} s from its first word`);
        u.words.forEach((w, k) => {
          const ready = readyAt(p, u, k);
          assert.ok(ready <= w.sung + 0.2 + 1e-6, `"${w.text}" (sung ${w.sung}) readable only ${(ready - w.sung).toFixed(3)} s after it is sung`);
        });
        assert.ok(m.wholeFor >= WHOLE - 1e-6, `${name}: unit "${u.words.map(w => w.text).join(' ')}" whole for ${m.wholeFor.toFixed(2)} s`);
        for (const w of u.words) assert.ok(u.start >= w.sung - 0.4 - 1e-6, `"${w.text}" drawn ${(w.sung - u.start).toFixed(2)} s before it is sung`);
      }
      // lateness never grows along the run (a unit drawn before its word is sung is not late: a joined unit starts
      // closer to its first word than a lone one, so the early lead itself varies)
      const lateBy = (x: number) => Math.max(0, x);
      assert.ok(lateBy(late[late.length - 1]) <= lateBy(late[Math.min(2, late.length - 1)]) + 1e-6, `lateness ${late[late.length - 1].toFixed(3)} at the end, ${late[Math.min(2, late.length - 1)].toFixed(3)} at the third unit`);
      for (const t of frames(0, lines[lines.length - 1].end + 3)) assert.ok(drawnUnits(p, t).length <= 1, `two units drawn at ${t.toFixed(2)} s`);
    });

test('tracking-squeeze: the close-up shows at the demo pace: wide letters on the first frame, closing up over several drawn frames, the tracking only ever tightening', () => {
  for (const given of LOOKS)
    for (const [lines, share, least] of [[verse(), 0.5, 4], [SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], 1, 5]] as const) {
      const p = planOf(lines, given);
      const rest = p.o.tracking.rest;
      let visible = 0;
      let multi = 0;
      for (const u of p.units) {
        const fs = frames(u.start, u.whole + F).filter(t => t >= u.start - 1e-9);
        const tracks = fs.map(t => unitPose(p, u, t)?.tracking ?? rest);
        for (let k = 1; k < tracks.length; k++) assert.ok(tracks[k] <= tracks[k - 1] + 1e-9, `${JSON.stringify(given)}: the tracking opens during the close-up of ${u.id}`);
        // the letters as drawn on the unit's first frame are spread wider than a word reads, and close over `least` frames
        const firstGap = widestGap(u, mine(p, u, fs[0]));
        const closing = fs.filter(t => !isWhole(p, u, t)).length;
        if (u.pieces.length > 1 && firstGap > READABLE && closing >= least) visible++;
        if (u.pieces.length > 1) multi++;
      }
      assert.ok(visible >= share * multi, `${JSON.stringify(given)}: only ${visible} of ${multi} units start spread and close over ${least} frames or more`);
    }
  // with room, the close-up takes its full 0.28 s and the word is whole by 0.16 s after it is sung
  const p = planOf([line('a', 'fire', 2, 3.5, [2])], { initial: false });
  const u = p.units[0];
  assert.ok(Math.abs(u.pop - 0.28) < 1e-9 && Math.abs(u.whole - 2.16) < 1e-9, `close-up ${u.pop}, whole at ${u.whole}`);
  assert.ok(widestGap(u, mine(p, u, u.start)) > 0.8, 'a short word starts spread most of an em apart');
});

test('tracking-squeeze: the widest tracking stays inside the region: a long word starts closer instead of getting smaller', () => {
  const short = planOf([line('a', 'go', 1, 2, [1])], { initial: false });
  const long = planOf([line('a', 'thunder', 1, 2, [1])], { initial: false });
  assert.equal(short.units[0].from, 1.2);
  const u = long.units[0];
  assert.ok(u.from < 1.2 && u.from >= long.o.tracking.rest + 0.3 - 1e-9, `a long word starts at ${u.from.toFixed(2)} em`);
  assert.ok(Math.abs(u.size - short.units[0].size) < 1e-6, 'the long word keeps its size');
  for (const t of frames(0.8, 3)) for (const b of boxesAt(long, t)) assert.ok(b.x >= long.box.x - 0.5 && b.x + b.w <= long.box.x + long.box.w + 0.5, `"${b.text}" outside at ${t.toFixed(2)}`);
});

test('tracking-squeeze: the giant initial is the key word\'s first letter on its baseline, slides across into place, and only a marked word has it', () => {
  const p = planOf([line('a', 'into the thunder now', 1, 4, [1, 1.6, 2.2, 3], 'into the <b>thunder</b> now')]);
  const inits = p.units.flatMap(u => u.pieces.filter(pc => pc.role === 'initial').map(pc => ({ u, pc })));
  assert.equal(inits.length, 1);
  const { u, pc } = inits[0];
  assert.equal(pc.text, 'T');
  assert.equal(u.words[pc.word].text, 'THUNDER');
  // on the baseline of the small letters beside it, and right before the word's second letter
  const second = u.pieces[u.pieces.indexOf(pc) + 1];
  const base = (q: typeof pc) => q.y + 0.86 * q.size;
  assert.ok(Math.abs(base(pc) - base(second)) < 1e-6);
  assert.ok(Math.abs(second.x - (pc.x + pc.w) - p.o.tracking.rest * u.size) < 1e-6);
  assert.ok(pc.size / second.size > 2);
  // it slides in from the far side: it starts well away from its place and lands on it
  const at = (t: number) => mine(p, u, t).find(d => d.role === 'initial')!.x;
  assert.ok(at(u.start) < pc.x - 0.5 * u.size, 'the initial starts away from its place, on the side away from its word');
  assert.ok(Math.abs(at(u.whole + F) - pc.x) < DRIFT_PX + 1e-6);
  // the plain look with no marks in the song: each line's longest word of 6 letters or more
  const q = planOf([line('a', 'we walked into the thunder', 1, 4, [1, 1.6, 2.2, 2.8, 3.4])]);
  assert.deepEqual(q.units.flatMap(x => x.pieces.filter(pc2 => pc2.role === 'initial').map(pc2 => x.words[pc2.word].text)), ['THUNDER']);
  // off: no initial
  assert.ok(planOf([line('a', 'the thunder', 1, 3, [1, 2], 'the <b>thunder</b>')], { initial: false }).units.every(x => x.pieces.every(pc2 => pc2.role !== 'initial')));
});

test('tracking-squeeze: the key colour (initial, outline letter) comes and goes at most 3 times in any second, counted on drawn frames', () => {
  const marked = run(20, 2, 0.15, 0.15).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text.split(' ')[0]}</b> ${l.text.split(' ')[1]}` } }));
  for (const given of LOOKS)
    for (const lines of [marked, run(20, 1, 0.2, 0.2), verse()]) {
      const p = planOf(lines, given);
      const changes: number[] = [];
      let prev = '';
      for (const t of frames(0, 50)) {
        const now = poseAt(p, t)
          .filter(d => d.keyColour && d.role !== 'letter')
          .map(d => d.unit)
          .join();
        if (now !== prev) changes.push(t);
        prev = now;
      }
      for (const at of changes) assert.ok(changes.filter(x => x >= at && x < at + 1 - 1e-9).length <= KEY_CHANGES, `${JSON.stringify(given)}: over 3 key colour changes in the second from ${at.toFixed(2)}`);
    }
  // on the verse the default still shows initials
  assert.ok(planOf(verse()).units.some(u => u.keyColour && u.pieces.some(pc => pc.role === 'initial')));
});

test('tracking-squeeze: while a unit is whole nothing of it changes strength, and its slight drift moves no letter more than a few px', () => {
  for (const given of LOOKS)
    for (const lines of [verse(), run(4, 3, 2, 2)]) {
      const p = planOf(lines, given);
      for (const u of p.units) {
        const settled = frames(u.whole + F, u.exit).filter(t => isWhole(p, u, t));
        if (!settled.length) continue;
        const firstXs = mine(p, u, settled[0]).map(d => d.x);
        for (const t of settled) {
          const ds = mine(p, u, t);
          assert.ok(ds.every(d => d.opacity === 1), `${u.id} dims while whole at ${t.toFixed(2)}`);
          ds.forEach((d, i) => assert.ok(Math.abs(d.x - firstXs[i]) <= DRIFT_PX + 1e-6, `${JSON.stringify(given)}: "${d.text}" drifts ${Math.abs(d.x - firstXs[i]).toFixed(1)} px`));
        }
      }
    }
});

test('tracking-squeeze: with a gap after it a unit opens out and fades; the next unit in a line cuts in', () => {
  const p = planOf([line('a', 'we run', 1, 1.8, [1, 1.5]), line('b', 'thunder', 4, 5, [4])]);
  const [a, b, c] = p.units;
  assert.ok(a.handover && a.gone === b.start, 'within a line the next word cuts in');
  assert.ok(!b.handover && b.gone > b.exit, 'the line\'s last word leaves on its own');
  const mid = (b.exit + b.gone) / 2;
  const ds = mine(p, b, mid);
  assert.ok(ds[0].opacity < 1 && ds[0].opacity > 0);
  assert.ok(widestGap(b, ds) > p.o.tracking.rest + 0.05, 'the letters open out as it leaves');
  assert.ok(c.start > b.gone);
});

test('tracking-squeeze: something of a slow line stays on screen for as long as it is sung', () => {
  const slow = { id: 's', text: 'we run thunder', start: 1, end: 7.5, words: [{ text: 'we', start: 1, end: 1.4 }, { text: 'run', start: 3, end: 3.4 }, { text: 'thunder', start: 5, end: 5.4 }] } as unknown as LyricLine;
  for (const given of LOOKS) {
    const p = planOf([slow, line('n', 'next one', 12, 13, [12, 12.5])], given);
    for (const t of frames(1.2, 7.5)) assert.ok(boxesAt(p, t).length, `${JSON.stringify(given)}: nothing of the slow line at ${t.toFixed(2)}`);
    const held = planOf([slow], { ...given, hold: 1 });
    assert.ok(held.units.at(-1)!.gone > p.units.filter(u => u.lineIds.includes('s')).at(-1)!.gone + 0.7, 'the hold option lengthens the stay');
  }
});

test('tracking-squeeze: the outline letter slides across the word to its own place and pushes the letters aside as it passes', () => {
  const lines = [line('a', 'zero', 1, 2.5, [1], '<b>zero</b>')];
  const p = planOf(lines, { look: 'slide', initial: false });
  const plain = planOf(lines, { initial: false });
  const u = p.units[0];
  const s = u.pieces.findIndex(pc => pc.role === 'slider');
  assert.equal(u.pieces[s].text, 'O');
  const at = (q: StylePlan, t: number) => mine(q, q.units[0], t).map(d => d.x);
  assert.ok(Math.abs(at(p, u.start)[s] - u.pieces[s].x) > u.size, 'the outline letter starts away from its place');
  assert.ok(Math.abs(at(p, u.whole + F)[s] - u.pieces[s].x) <= DRIFT_PX + 1e-6, 'and lands on it');
  // part way through, some letter stands off where the plain close-up has it
  const pushed = frames(u.start, u.whole).some(t => at(p, t).some((x, i) => i !== s && Math.abs(x - at(plain, t)[i]) > 0.1 * u.size));
  assert.ok(pushed, 'no letter is pushed aside');
  // the outline letter keeps the key colour cap: in a fast run some units close up without it
  const fast = planOf(run(20, 2, 0.15, 0.15).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text.split(' ')[0]}</b> ${l.text.split(' ')[1]}` } })), { look: 'slide' });
  assert.ok(fast.units.some(x => !x.keyColour) && fast.units.some(x => x.keyColour));
});

test('tracking-squeeze: the echo trails the moving letters and settles inside them once they rest', () => {
  const p = planOf([line('a', 'kinetic', 1, 3, [1])], { look: 'echo', initial: false });
  const u = p.units[0];
  const lags = [0.35, 0.7, 1];
  const mid = u.start + u.pop / 2;
  const now = mine(p, u, mid).map(d => d.x);
  const trail = trailAt(p, u, mid, lags)!;
  // the outermost letter's copies lie further out, where it was
  const outer = 0;
  assert.ok(trail[0][outer] < now[outer] && trail[2][outer] <= trail[0][outer]);
  // from the first frame the unit is whole, every copy lies inside its letter
  for (const t of frames(u.whole, u.exit).filter(x => isWhole(p, u, x))) {
    const restNow = mine(p, u, t).map(d => d.x);
    for (const row of trailAt(p, u, t, lags)!) row.forEach((x, i) => assert.ok(Math.abs(x - restNow[i]) < 1e-6, `the echo is outside its letter at ${t.toFixed(2)}`));
  }
});

test('tracking-squeeze: one size a line, centred, the step between lines at most 1.25, never under the floor; small letters at least a quarter of the initial', () => {
  const lines = [line('a', 'we run', 1, 1.8, [1, 1.4]), line('b', 'internationalisation', 2, 3, [2]), line('c', 'go now', 3.5, 4.3, [3.5, 3.9]), line('d', 'and the night is ours', 5, 7, [5, 5.5, 6, 6.5, 6.9], 'and the <b>night</b> is ours')];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    for (const u of p.units) assert.ok(Math.abs(u.block.x + u.block.w / 2 - (p.box.x + p.box.w / 2)) < 1, `${u.id} is not centred`);
    const byLine = new Map<string, number[]>();
    for (const u of p.units) byLine.set(u.lineIds[0], [...(byLine.get(u.lineIds[0]) ?? []), u.size]);
    const sizes = [...byLine.values()].map(s => s[0]);
    for (const [, s] of byLine) assert.ok(Math.max(...s) - Math.min(...s) < 1e-6);
    for (let k = 1; k < sizes.length; k++) assert.ok(Math.max(sizes[k], sizes[k - 1]) / Math.min(sizes[k], sizes[k - 1]) <= STEP + 1e-6);
    for (const s of sizes) assert.ok(s >= FLOOR * 960 - 1e-6);
    for (const u of p.units) {
      const big = Math.max(...u.pieces.map(pc => pc.size));
      for (const pc of u.pieces) assert.ok(pc.size >= big / 4 - 1e-6);
    }
  }
});

test('tracking-squeeze: edge cases: a one-word line, a one-letter word, a 2 s word, a 20-word line, an empty line, no word times, Telugu and Japanese', () => {
  const lines = [
    line('a', 'thunder', 1, 1.8, [1]),
    line('b', 'I', 2.2, 2.8, [2.2]),
    line('c', 'goooone', 3.2, 5.2, [3.2]),
    line('d', '', 5.4, 5.6),
    line('e', Array.from({ length: 20 }, (_, i) => `w${i}`).join(' '), 6, 14),
    line('f', 'no word times here', 15, 17),
    line('g', 'మనసు 心 love', 18, 20, [18, 18.7, 19.3]),
  ];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    const texts = p.units.flatMap(u => u.words.map(w => w.text));
    for (const w of ['THUNDER', 'I', 'GOOOONE', 'NO', 'TIMES', 'మనసు', '心', 'LOVE']) assert.ok(texts.includes(w), `${w} is not drawn`);
    assert.equal(texts.filter(w => /^W\d+$/.test(w)).length, 20);
    assert.ok(!p.units.some(u => u.lineIds.includes('d')));
    // the one-letter word still arrives with a move (it slides in), and the 2 s word holds through its line
    const one = p.units.find(u => u.words[0].text === 'I')!;
    assert.ok(Math.abs(mine(p, one, one.start)[0].x - one.pieces[0].x) > 5, 'the one-letter word does not move');
    const long = p.units.find(u => u.words[0].text === 'GOOOONE')!;
    assert.ok(long.gone >= 5.2 - 1e-6);
    // a word in a script that is not split moves whole
    const te = p.units.find(u => u.words.some(w => w.text === 'మనసు'))!;
    assert.ok(te.pieces.some(pc => pc.text === 'మనసు'));
  }
});

test("tracking-squeeze: a part's last unit is gone before the next line of another part (manifest.lyrics), less 0.2 s and a frame, checked with splitByScore", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + MARGIN;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'tracking-squeeze', chorus: 'other' } as never, ['tracking-squeeze', 'other']);
      const own = parts.find(x => x.id === 'tracking-squeeze')!;
      const p = plan({ lines: own.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps: FPS, measure: STAND_IN_MEASURE });
      const last = p.units.filter(u => u.lineIds.includes('v1')).at(-1)!;
      const bound = chorus - MARGIN - F;
      const m = measured(p, last);
      assert.ok(last.gone <= bound + 1e-6 || last.gone <= m.wholeFrom + WHOLE + 2 * F, `room ${room} ${JSON.stringify(given)}: drawn until ${last.gone.toFixed(2)} s, past the bound ${bound.toFixed(2)}`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `room ${room} ${JSON.stringify(given)}: whole for ${m.wholeFor.toFixed(2)} s`);
      for (const t of frames(chorus, chorus + 1.2)) assert.deepEqual(boxesAt(p, t), [], `drawn at ${t.toFixed(2)} s, over the other part's line`);
      if (room >= 0.5) assert.ok(last.gone <= bound + 1e-6);
      // with an empty manifest.lyrics it keeps the unbounded behaviour
      const free = planOf(own.lines, given, REGION, manifestOf(20));
      assert.ok(free.units.filter(u => u.lineIds.includes('v1')).at(-1)!.gone > bound);
    }
});

test('tracking-squeeze: the colours: an outline letter or echo never the words\' own white; options of the wrong kind draw the default look; nothing after the song ends', () => {
  assert.notEqual(coloursOf(trusted({ look: 'slide' })).accent, '#ffffff');
  assert.notEqual(coloursOf(trusted({ look: 'echo' }), { word: '#ff2d4a', hero: '#fff' }).accent, '#ff2d4a');
  assert.deepEqual(trusted({ size: 'big', font: 'Comic', tracking: { start: 'wide', rest: 9 }, initial: 'yes', look: 'zoom', hold: -1 }), DEFAULTS);
  const lines = [line('a', 'still here', 1, 3, [1, 1.5])];
  assert.deepEqual(boxesAt(planOf(lines, { look: 'zoom' }), 2.5), boxesAt(planOf(lines), 2.5));
  const p = planOf([line('z', 'the end', 9.5, 9.9, [9.5, 9.7])], {}, REGION, manifestOf(10));
  assert.deepEqual(boxesAt(p, 10 - F), []);
});

test('tracking-squeeze: the busiest frame of the demo verse draws a modest number of pieces', () => {
  let worst = 0;
  for (const given of LOOKS) {
    const p = planOf([...verse(), line('long', 'Pneumonoultramicroscopicsilicovolcanoconiosis', 50, 52, [50])], given);
    for (const t of frames(15, 53)) worst = Math.max(worst, poseAt(p, t).length * ((given as { look?: string }).look === 'echo' ? 4 : 1));
  }
  // a piece is one element (the echo look draws three trailing copies beside each letter)
  assert.ok(worst <= 200, `${worst} elements on the busiest frame`);
});

test("tracking-squeeze: an ordinary verse keeps its lines' own phrases: a line's short tail joins its own line, never the next line's first word", () => {
  // the demo's opening lines, with stand-in words: two two-word lines, then a four-word line
  const lines = [
    line('a', 'hats on,', 16.04, 16.56, [16.04, 16.4]),
    line('b', 'coat on,', 16.56, 17.04, [16.56, 16.84]),
    line('c', 'rope on a chain,', 17.04, 17.82, [17.04, 17.34, 17.44, 17.52]),
  ];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    const texts = p.units.map(u => u.words.map(w => w.text).join(' '));
    assert.ok(texts.includes('HATS ON,') && texts.includes('COAT ON,'), `${JSON.stringify(given)}: ${JSON.stringify(texts)}`);
    for (const u of p.units) assert.equal(u.lineIds.length, 1, `${JSON.stringify(given)}: "${texts[p.units.indexOf(u)]}" crosses a line break`);
  }
});

test('tracking-squeeze: on the fast cases no unit changes strength more than 3 times a second (a fade in or out counts once), counted on drawn frames', () => {
  for (const given of LOOKS)
    for (const name of ['a chant of two-word lines 0.3 s apart', 'one-word lines 0.2 s apart', 'a word every 0.15 s', 'a line at 0.12 s a word']) {
      const p = planOf(SONGS[name], given);
      for (const u of p.units) {
        const changes: number[] = [];
        let prev = 0;
        let rising = 0;
        for (const t of frames(u.start - 2 * F, u.gone + 2 * F)) {
          const now = mine(p, u, t)[0]?.opacity ?? 0;
          const dir = Math.sign(Math.round((now - prev) * 1000));
          if (dir && dir !== rising) changes.push(t);
          if (dir) rising = dir;
          prev = now;
        }
        for (const at of changes) assert.ok(changes.filter(x => x >= at && x < at + 1).length <= 3, `${JSON.stringify(given)} ${name}: ${u.id} changes strength over 3 times in the second from ${at.toFixed(2)}`);
      }
    }
});

test('tracking-squeeze: the slide look over the whole demo song: the outline letter slides on every unit, but the key colour is only ever on a marked word, at most 3 arrivals in any second, counted on drawn frames', () => {
  for (const given of [VARIANTS[0], { look: 'slide' }]) {
    const p = planOf(song(), given, REGION, manifestOf(200));
    const end = SONG[SONG.length - 1][1] + 3;
    const arrivals: number[] = [];
    let before = new Set<string>();
    let plainSliders = 0;
    for (const t of frames(0, end)) {
      const ds = poseAt(p, t);
      const keyed = ds.filter(d => d.keyColour);
      for (const d of keyed) {
        const u = p.units.find(x => x.id === d.unit)!;
        assert.ok(u.words[d.word].key, `${JSON.stringify(given)}: a key-coloured ${d.role} "${d.text}" on the unmarked word "${u.words[d.word].text}" at ${t.toFixed(2)} s`);
      }
      const now = new Set(keyed.map(d => d.unit));
      for (const id of now) if (!before.has(id)) arrivals.push(t);
      before = now;
      plainSliders += ds.filter(d => d.role === 'slider' && !d.keyColour).length;
    }
    for (const at of arrivals) assert.ok(arrivals.filter(x => x >= at && x < at + 1 - 1e-9).length <= KEY_CHANGES, `${JSON.stringify(given)}: over 3 key-colour arrivals in the second from ${at.toFixed(2)}`);
    assert.ok(arrivals.length > 10, 'marked words still get the key colour');
    assert.ok(plainSliders > 0, 'units with no marked word still have their outline letter, in the words\' own colour');
    // every unit with a word of two letters or more has its outline letter
    for (const u of p.units) if (u.words.some(w => w.text.length >= 2)) assert.ok(u.pieces.some(pc => pc.role === 'slider'), `${u.id} has no outline letter`);
  }
});

test('tracking-squeeze: the giant initial never shows at half strength or more over a letter of its row, counted on drawn frames over the whole demo song; at rest it is at full strength', () => {
  for (const given of [{}, { look: 'slide' }, { look: 'echo' }]) {
    const p = planOf(song(), given, REGION, manifestOf(200));
    let initials = 0;
    for (const u of p.units) {
      const i = u.pieces.findIndex(pc => pc.role === 'initial');
      if (i < 0) continue;
      initials++;
      for (const t of frames(u.start, u.gone)) {
        const ds = mine(p, u, t);
        const me = ds.find(d => d.piece === i);
        if (!me || me.opacity < 0.5) continue;
        for (const d of ds) {
          if (d.piece === i || u.pieces[d.piece].row !== u.pieces[i].row) continue;
          const overlap = Math.min(me.x + me.w, d.x + d.w) - Math.max(me.x, d.x);
          assert.ok(overlap <= 1e-6, `${JSON.stringify(given)}: the initial "${me.text}" at ${me.opacity.toFixed(2)} overlaps "${d.text}" by ${overlap.toFixed(1)} px at ${t.toFixed(2)} s`);
        }
        if (isWhole(p, u, t)) assert.ok(me.opacity === 1, `${JSON.stringify(given)}: the resting initial at ${me.opacity.toFixed(2)}`);
      }
    }
    assert.ok(initials > 20, `only ${initials} initials`);
  }
});

test('tracking-squeeze: the echo over the whole demo song: once a unit is whole every copy lies inside its letter (no doubled or stray letter on a held word)', () => {
  const p = planOf(song(), VARIANTS[1], REGION, manifestOf(200));
  const lags = [0.35, 0.7, 1];
  for (const u of p.units)
    for (const t of frames(u.whole - F, u.exit + F)) {
      if (!isWhole(p, u, t)) continue;
      const xs = mine(p, u, t).map(d => d.x);
      for (const row of trailAt(p, u, t, lags)!) row.forEach((x, i) => assert.ok(Math.abs(x - xs[i]) < 0.5, `${u.id}: a copy of "${u.pieces[i].text}" ${(x - xs[i]).toFixed(1)} px off its letter at ${t.toFixed(2)} s`));
    }
});
