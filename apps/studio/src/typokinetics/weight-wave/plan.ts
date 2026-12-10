// weight-wave's plan: where every letter sits and when each line (or word) shows, worked out once from the lines,
// and how heavy, wide and leaning each letter is at a moment. Pure, with no JSX, so it is tested in node with a
// stand-in measure; index.tsx only draws `lettersAt` for the current frame.
//
// The layout is decided once and the words never overflow it. With the wave on the weight alone, a row's letters sit
// side by side at their width of the moment, centred, in a row fitted thin with room for a crest (so a thin word keeps
// its own tracking and the row only breathes about its middle). Otherwise (a swell, or the width axis) each letter has
// a slot as wide as it is bold: a thin letter sits in the middle of its slot, or is stretched to fill it.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Options } from './options.ts';

/** One letter (a grapheme), placed in frame pixels at rest. */
export type Letter = {
  ch: string;
  /** Its slot's left edge and width: the letter's width at the bold end, or a little less (`slotOf`). */
  x: number;
  w: number;
  /** Its width at the bold end. */
  bold: number;
  /** Its width at the thin end (the same as `w` when only one weight can be measured). */
  thin: number;
  /** Its place along the wave: letters count 1, a space or a new row 1 more. */
  idx: number;
  /** The space before it in its row (a word's first letter after another word), px. */
  pre: number;
  /** Its place in its row, for a wave that runs row by row. */
  col: number;
  row: number;
  hero: boolean;
};
/** A row at rest: its top, its slots' left edge and width, its letters (`first`, `count`), and the room it may grow to, centred on `mid`. */
export type Row = {
  y: number;
  x: number;
  w: number;
  first: number;
  count: number;
  len: number;
  mid: number;
  room: number;
};
/** A word's letters along the wave (from `a` up to `b`) and when it is sung. */
type Span = { a: number; b: number; start: number; end: number };
export type Screen = {
  id: string;
  from: number;
  to: number;
  /** Replaced by the next one (a hard cut), or relaxing to thin and fading out over `fadeOut`. */
  cut: boolean;
  fadeOut: number;
  size: number;
  rows: Row[];
  letters: Letter[];
  spans: Span[];
  /** Crests or swells start at these song times. */
  launches: number[];
  /** Whether they are the song's beats (else a steady period, and a travelling crest runs freely). */
  beat: boolean;
  /** The middle of the screen, which a swell grows from. */
  cx: number;
  cy: number;
};
export type StylePlan = { screens: Screen[]; o: Options };

/** A letter as it is drawn at a moment. */
export type LetterPose = {
  ch: string;
  /** The box it fills (scaled and leaning), in frame pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where its upright, unscaled glyph sits, and how it is drawn there. */
  left: number;
  top: number;
  /** Its width as drawn, before the lean and the screen's scale: its width at this weight times `scaleX`. */
  drawn: number;
  size: number;
  weight: number;
  scaleX: number;
  skew: number;
  /** The whole screen's scale about (cx, cy), and its opacity. */
  scale: number;
  cx: number;
  cy: number;
  opacity: number;
  hero: boolean;
  /** 0 thin to 1 bold: where the wave is on this letter. */
  f: number;
};

/** Rows sit this many times the size apart (capitals stack tighter). */
const pitchOf = (o: Options) => (o.caps ? 0.95 : 1.15);
/** Seconds a screen fades out over when nothing replaces it; it relaxes to thin over RELAX before that. */
const FADE = 0.2;
const RELAX = 0.35;
/** Seconds the swell entrance takes. */
const ENTER = 0.25;
/**
 * Seconds a line's last word takes to land, for its dwell; the time a screen is given before the next takes its place
 * when screens come faster than that (a line, a word); and the most a screen waits past its own first word for it:
 * on a run of fast lines each shows for less, and lateness never adds up.
 */
const LAND = 0.3;
const LEAST = 0.4;
const LEAST_WORD = 0.15;
export const LATE = 0.2;
/** A hero word never thins below this much of the way to bold. */
const HERO_FLOOR = 0.35;
/** In a travelling wave, the word being sung never thins below this much of the way to bold. */
const SUNG_FLOOR = 0.25;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};
const inRange = (v: number, a: number, b: number) => v >= a && v <= b;
const oneOf = <T extends string>(v: T, list: readonly T[], fallback: T): T =>
  list.includes(v) ? v : fallback;

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  if (!inRange(o.size, 20, 600)) o.size = d.size;
  if (!o.font.trim()) o.font = d.font;
  o.unit = oneOf(o.unit, ['line', 'word'], d.unit);
  o.enter = oneOf(o.enter, ['cut', 'swell'], d.enter);
  if (!inRange(o.hold, 0, 5)) o.hold = d.hold;
  const weight = { ...o.weight };
  if (!inRange(weight.thin, 100, 900)) weight.thin = d.weight.thin;
  if (!inRange(weight.bold, 100, 1000)) weight.bold = d.weight.bold;
  if (weight.bold <= weight.thin) Object.assign(weight, d.weight);
  o.weight = weight;
  const w = { ...o.wave };
  w.mode = oneOf(w.mode, ['sung', 'travel', 'swell'], d.wave.mode);
  w.axis = oneOf(w.axis, ['weight', 'width', 'both'], d.wave.axis);
  if (!inRange(w.width, 0.5, 12)) w.width = d.wave.width;
  if (!inRange(w.speed, 0.5, 80)) w.speed = d.wave.speed;
  if (!inRange(w.period, 0.3, 20)) w.period = d.wave.period;
  if (!inRange(w.beats, 1, 32)) w.beats = d.wave.beats;
  w.beats = Math.round(w.beats);
  if (!inRange(w.slant, -30, 30)) w.slant = d.wave.slant;
  if (!inRange(w.stretch, 0, 4)) w.stretch = d.wave.stretch;
  if (!inRange(w.shrink, 0.3, 1)) w.shrink = d.wave.shrink;
  o.wave = w;
  const s = { ...o.stripes };
  if (!inRange(s.size, 0.02, 0.6)) s.size = d.stripes.size;
  o.stripes = s;
  return o;
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number =>
  Math.min(region.width, region.height) * 0.05;

/** Seconds a line of n words stays whole after it is sung: about 1 s for a word or two, 0.3 s + 0.12 s a word for more, plus `hold`. */
export const dwellOf = (words: number, hold: number) =>
  (words <= 2 ? 1 : 0.3 + 0.12 * words) + hold;

const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

type Word = { text: string; start: number; end: number; hero: boolean };

/** The line's words with their times: its own when they spell the line, else its text spread evenly over its time; hero words marked. */
export const wordsOf = (line: LyricLine): Word[] => {
  const html =
    typeof line.metadata?.htmlText === 'string' ? line.metadata.htmlText : '';
  const heroes = new Set<string>();
  for (const m of html.matchAll(/<b>(.*?)<\/b>/gi))
    for (const w of m[1].replace(/<[^>]+>/g, ' ').split(/\s+/))
      if (bare(w)) heroes.add(bare(w));
  const own = (line.words ?? []).filter(w => w.text.trim());
  const words =
    own.length && bare(own.map(w => w.text).join('')) === bare(line.text)
      ? own.map(w => ({ text: w.text.trim(), start: w.start, end: w.end }))
      : (() => {
          const texts = line.text.split(/\s+/).filter(Boolean);
          const step = (line.end - line.start) / Math.max(1, texts.length);
          return texts.map((text, i) => ({
            text,
            start: line.start + i * step,
            end: line.start + (i + 1) * step,
          }));
        })();
  return words.map(w => ({ ...w, hero: heroes.has(bare(w.text)) }));
};

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;
/** A text's letters as a reader sees them: a Telugu letter keeps its vowel signs. */
export const graphemes = (s: string): string[] =>
  segmenter ? [...segmenter.segment(s)].map(g => g.segment) : [...s];

/** The ways to cut `n` widths into `rows` rows in order, the one whose widest row is narrowest: the end index of each row. */
const balance = (widths: number[], space: number, rows: number): number[] => {
  const n = widths.length;
  const span = (i: number, j: number) =>
    widths.slice(i, j).reduce((a, b) => a + b, 0) + space * (j - i - 1);
  // best[k][j]: the narrowest widest row for the first j widths in k rows
  const best: number[][] = Array.from({ length: rows + 1 }, () =>
    Array(n + 1).fill(Infinity),
  );
  const cut: number[][] = Array.from({ length: rows + 1 }, () =>
    Array(n + 1).fill(0),
  );
  best[0][0] = 0;
  for (let k = 1; k <= rows; k++)
    for (let j = k; j <= n; j++)
      for (let i = k - 1; i < j; i++) {
        const v = Math.max(best[k - 1][i], span(i, j));
        if (v < best[k][j]) {
          best[k][j] = v;
          cut[k][j] = i;
        }
      }
  const ends: number[] = [];
  for (let k = rows, j = n; k > 0; k--) {
    ends.unshift(j);
    j = cut[k][j];
  }
  return ends;
};

/**
 * The words laid out in rows, as big as they fit the box (never above `cap`): the row count that gives the biggest
 * letters, or fewer rows when they are nearly as big. Every letter gets a slot at its bold width; the rows are centred.
 */
const layout = (
  words: Word[],
  box: { x: number; y: number; width: number; height: number },
  cap: number,
  o: Options,
  measure: Measure,
  measureThin: Measure,
) => {
  const U = 100;
  const text = (w: Word) => (o.caps ? w.text.toUpperCase() : w.text);
  const letters = words.map(w => graphemes(text(w)));
  const unit = letters.map(ls => ls.map(ch => measure(ch, U) / U));
  const thinUnit = letters.map(ls => ls.map(ch => measureThin(ch, U) / U));
  const frac = slotOf(o);
  const slotUnit = unit.map((ls, i) =>
    ls.map((u, j) => lerp(Math.min(u, thinUnit[i][j]), u, frac)),
  );
  // a bold letter is wider than a slot short of its bold width: room for it at the row's ends
  const overflow =
    (1 - frac) *
    Math.max(
      0,
      ...unit.flatMap((ls, i) =>
        ls.map((u, j) => u - Math.min(u, thinUnit[i][j])),
      ),
    );
  // packed: letters sit side by side at their width of the moment, the row centred, so a thin word keeps its tracking;
  // the row is fitted thin with room for a crest. Otherwise every letter has a slot at its bold width.
  const packed = isPacked(o);
  const reserve = packed
    ? 2 *
      o.wave.width *
      Math.max(
        0,
        ...unit.flatMap((ls, i) =>
          ls.map((u, j) => u - Math.min(u, thinUnit[i][j])),
        ),
      )
    : overflow;
  const widths = (
    packed
      ? thinUnit.map((ls, i) => ls.map((u, j) => Math.min(u, unit[i][j])))
      : slotUnit
  ).map(ls => ls.reduce((a, b) => a + b, 0));
  const space = measure(' ', U) / U || 0.25;
  const lean = Math.tan((Math.abs(o.wave.slant) * Math.PI) / 180);
  const pitch = pitchOf(o);
  let pick = { rows: 1, size: 0, ends: [words.length] };
  const tries: (typeof pick)[] = [];
  for (let r = 1; r <= words.length; r++) {
    const ends = balance(widths, space, r);
    let widest = 0;
    let start = 0;
    for (const end of ends) {
      widest = Math.max(
        widest,
        widths.slice(start, end).reduce((a, b) => a + b, 0) +
          space * (end - start - 1),
      );
      start = end;
    }
    const size = Math.min(
      cap,
      box.width / (widest + reserve + lean),
      box.height / ((r - 1) * pitch + 1),
    );
    tries.push({ rows: r, size, ends });
    if (r >= 8 && size < tries[r - 2].size) break;
  }
  const most = Math.max(...tries.map(t => t.size));
  pick = tries.find(t => t.size >= 0.9 * most) ?? tries[0];
  const { size, ends } = pick;
  const total = (ends.length - 1) * pitch * size + size;
  const top = box.y + (box.height - total) / 2;
  const rows: Row[] = [];
  const out: Letter[] = [];
  const spans: { a: number; b: number; word: number }[] = [];
  let idx = 0;
  let start = 0;
  ends.forEach((end, r) => {
    const rowWords = words.slice(start, end).map((_, k) => start + k);
    const w =
      slotUnit
        .slice(start, end)
        .flat()
        .reduce((a, b) => a + b, 0) *
        size +
      space * size * (end - start - 1);
    let x = box.x + (box.width - w) / 2;
    const first = out.length;
    let col = 0;
    rowWords.forEach((wi, k) => {
      const pre = k ? space * size : 0;
      if (k) {
        x += space * size;
        idx += 1;
        col += 1;
      }
      const a = idx;
      letters[wi].forEach((ch, li) => {
        const lw = slotUnit[wi][li] * size;
        const bold = unit[wi][li] * size;
        out.push({
          ch,
          x,
          w: lw,
          bold,
          thin: Math.min(bold, thinUnit[wi][li] * size),
          pre: li ? 0 : pre,
          idx,
          col,
          row: r,
          hero: words[wi].hero,
        });
        x += lw;
        idx += 1;
        col += 1;
      });
      spans.push({ a, b: idx, word: wi });
    });
    rows.push({
      y: top + r * pitch * size,
      x: box.x + (box.width - w) / 2,
      w,
      first,
      count: out.length - first,
      len: col,
      mid: box.x + box.width / 2,
      room: box.width - lean * size,
    });
    idx += 1;
    start = end;
  });
  return {
    size,
    rows,
    letters: out,
    spans,
    cy: top + total / 2,
    cx: box.x + box.width / 2,
  };
};

/**
 * How far from its thin width to its bold width a letter's slot is: a crest running through the weight alone gets
 * slots a little short of bold (a bold letter spills a hair into the space of its thinner neighbours, and a thin word
 * is not spaced out); a swell, or the width axis, gets the whole bold width.
 */
export const slotOf = (o: Options) =>
  o.wave.axis === 'weight' && o.wave.mode !== 'swell' ? 0.7 : 1;

/** Whether letters sit side by side at their width of the moment (axis weight, a crest running through): else each has a bold slot. */
export const isPacked = (o: Options) =>
  o.wave.axis === 'weight' && o.wave.mode === 'sung';

/** When the crests or swells start, from `from` to `to`: on every `beats`-th beat when asked and the song has beats, else every `period` seconds. */
const launchesOf = (
  from: number,
  to: number,
  o: Options,
  manifest: Manifest,
): number[] => {
  const beats = (manifest.beats?.list ?? [])
    .map(b => b.t)
    .filter(t => Number.isFinite(t));
  if (o.wave.onBeat && beats.length > 1) {
    const out = beats
      .filter((_, i) => i % o.wave.beats === 0)
      .filter(t => t >= from - 1e-6 && t < to);
    return out.length && out[0] - from < 1e-6 ? out : [from, ...out];
  }
  const out: number[] = [];
  for (let t = from; t < to && out.length < 10000; t += o.wave.period)
    out.push(t);
  return out;
};

type Timed = {
  id: string;
  words: Word[];
  from: number;
  to: number;
  cut: boolean;
};

/** The screens in time: a line each (unit line) or a word each (unit word), each held until the next comes or its dwell is over. */
const timeline = (lines: LyricLine[], o: Options, songEnd: number): Timed[] => {
  const shown = [...lines]
    .filter(l => l.text.trim())
    .sort((a, b) => a.start - b.start);
  const lineFroms: number[] = [];
  shown.forEach((l, i) =>
    lineFroms.push(Math.max(0, l.start, i ? Math.min(lineFroms[i - 1] + LEAST, l.start + LATE) : 0)),
  );
  const out: Timed[] = [];
  shown.forEach((line, i) => {
    const words = wordsOf(line);
    const from = lineFroms[i];
    const last = Math.max(
      from,
      words.length ? words[words.length - 1].start : line.start,
    );
    const held =
      Math.max(line.end, last + LAND) +
      dwellOf(o.unit === 'word' ? 1 : words.length, o.hold);
    const nextFrom = i + 1 < shown.length ? lineFroms[i + 1] : Infinity;
    const cut = nextFrom <= held + FADE;
    const to = Math.min(cut ? nextFrom : held + FADE, songEnd);
    if (o.unit === 'line') {
      out.push({ id: line.id, words, from, to, cut });
      return;
    }
    // a word each, held until the next word comes
    const froms: number[] = [];
    words.forEach((w, k) =>
      froms.push(
        Math.max(from, k ? Math.max(w.start, Math.min(froms[k - 1] + LEAST_WORD, w.start + LATE)) : from),
      ),
    );
    words.forEach((w, k) => {
      const lastWord = k === words.length - 1;
      out.push({
        id: `${line.id}-${k}`,
        words: [w],
        from: froms[k],
        to: lastWord ? to : Math.min(froms[k + 1], to),
        cut: lastWord ? cut : true,
      });
    });
  });
  return out.filter(s => s.to > s.from);
};

/** The plan's input: a measure of the thin end may be given; without one, letters are taken as wide thin as bold. */
export type WavePlanInput = PlanInput<Options> & { measureThin?: Measure };

/**
 * A screen a line (or a word), laid out in rows filling the region's width, with when it shows. A line with no text
 * is left out; word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({
  lines,
  region,
  options,
  manifest,
  fps,
  measure,
  measureThin,
}: WavePlanInput): StylePlan => {
  const o = trusted(options);
  const edge = edgeOf(region);
  const box = {
    x: region.x + edge,
    y: region.y + edge,
    width: Math.max(1, region.width - 2 * edge),
    height: Math.max(1, region.height - 2 * edge),
  };
  const cap = o.size * (region.width / 960);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const screens = timeline(lines, o, songEnd).map(
    ({ id, words, from, to, cut }): Screen => {
      const laid = layout(words, box, cap, o, measure, measureThin ?? measure);
      return {
        id,
        from,
        to,
        cut,
        fadeOut: cut ? 0 : Math.min(FADE, (to - from) / 3),
        size: laid.size,
        rows: laid.rows,
        letters: laid.letters,
        spans: laid.spans.map(s => ({
          a: s.a,
          b: s.b,
          start: words[s.word].start,
          end: Math.max(words[s.word].start + 0.05, words[s.word].end),
        })),
        launches: launchesOf(from, to, o, manifest),
        beat: o.wave.onBeat && (manifest.beats?.list ?? []).length > 1,
        cx: laid.cx,
        cy: laid.cy,
      };
    },
  );
  return { screens, o };
};

/** A crest's height at distance d (in letters) from its middle: a smooth bump `half` letters to each side. */
const bump = (d: number, half: number) =>
  Math.abs(d) >= half ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / half);

/** Where the sung crest is along the wave at song time t: on the letter being sung, then running off the end. */
const sungAt = (s: Screen, t: number, o: Options): number => {
  const half = o.wave.width;
  if (!s.spans.length || t < s.spans[0].start) return -half - 1;
  for (let i = 0; i < s.spans.length; i++) {
    const sp = s.spans[i];
    const next = s.spans[i + 1];
    if (t < sp.end)
      return lerp(sp.a, sp.b - 1, clamp((t - sp.start) / (sp.end - sp.start)));
    if (next && t < next.start) return sp.b - 1;
  }
  const lastSpan = s.spans[s.spans.length - 1];
  return lastSpan.b - 1 + (t - lastSpan.end) * o.wave.speed;
};

/** A swell's height `u` seconds after it starts, `p` seconds before the next: up, hold, down, rest thin. */
const swellAt = (u: number, p: number) => {
  if (u < 0) return 0;
  const k = u / p;
  if (k < 0.2) return smooth(k / 0.2);
  if (k < 0.62) return 1;
  if (k < 0.8) return 1 - smooth((k - 0.62) / 0.18);
  return 0;
};

/** How far toward bold each letter of a screen is at song time t (0 thin, 1 bold). */
export const waveAt = (s: Screen, t: number, o: Options): number[] => {
  const half = o.wave.width;
  // a screen left on its own relaxes to thin before it fades
  const relax = s.cut ? 1 : clamp((s.to - s.fadeOut - t) / RELAX);
  let f: (l: Letter) => number;
  if (o.wave.mode === 'swell') {
    const i = s.launches.findLastIndex(x => x <= t);
    const v =
      i < 0
        ? 0
        : swellAt(
            t - s.launches[i],
            Math.max(
              0.3,
              (s.launches[i + 1] ?? s.launches[i] + o.wave.period) -
                s.launches[i],
            ),
          );
    f = () => v;
  } else if (o.wave.mode === 'travel' && !s.beat) {
    // a free wave: the crest runs through its row from before its first letter to past its last and starts again at
    // once, for as long as the screen shows; each row runs out of step with the one above
    f = l => {
      const loop = s.rows[l.row].len + 2 * half;
      const at =
        ((((t - s.from) * o.wave.speed + l.row * 0.3 * loop) % loop) + loop) %
        loop;
      return bump(l.col - (at - half), half);
    };
  } else if (o.wave.mode === 'travel') {
    // on the beat: a crest starts on each beat and runs through its row; rows follow each other a little late
    const recent = s.launches.filter(x => x <= t).slice(-4);
    f = l =>
      Math.max(
        0,
        ...recent.map(x =>
          bump(l.col - ((t - x - l.row * 0.12) * o.wave.speed - half), half),
        ),
      );
  } else {
    const p = sungAt(s, t, o);
    f = l => bump(l.idx - p, half);
  }
  // in a travelling wave the word being sung sits a little heavier
  const sung =
    o.wave.mode === 'travel'
      ? s.spans.find(sp => t >= sp.start && t < sp.end)
      : undefined;
  return s.letters.map(l => {
    let v = clamp(f(l) * relax);
    if (sung && l.idx >= sung.a && l.idx < sung.b)
      v = Math.max(v, SUNG_FLOOR * relax);
    return l.hero ? Math.max(v, HERO_FLOOR * relax) : v;
  });
};

/** How much of a screen shows at song time t, 0 to 1, and how big it is. */
const presence = (s: Screen, t: number, o: Options) => {
  if (t <= s.from || t >= s.to) return { opacity: 0, scale: 1 };
  const enter =
    o.enter === 'swell'
      ? smooth((t - s.from) / Math.min(ENTER, (s.to - s.from) / 3))
      : 1;
  const out = s.fadeOut > 0 ? clamp((s.to - t) / s.fadeOut) : 1;
  return {
    opacity: Math.min(o.enter === 'swell' ? Math.max(0.01, enter) : 1, out),
    scale: lerp(0.85, 1, enter),
  };
};

/** Every letter that shows at song time t, as it is drawn then. */
export const lettersAt = (p: StylePlan, t: number): LetterPose[] => {
  const { o } = p;
  const span = o.weight.bold - o.weight.thin;
  const lean = Math.tan((o.wave.slant * Math.PI) / 180);
  return p.screens.flatMap(s => {
    const { opacity, scale: enterScale } = presence(s, t, o);
    if (opacity <= 0) return [];
    const f = waveAt(s, t, o);
    const mean = f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0;
    const scale =
      enterScale * (o.wave.mode === 'swell' ? lerp(o.wave.shrink, 1, mean) : 1);
    // with axis width, a row's slots share its width out by how far each letter is toward bold
    const slots = s.letters.map(l => ({ x: l.x, w: l.w }));
    // packed, the letters sit side by side at their width of the moment, the row centred and never wider than its room
    const squeeze = s.letters.map(() => 1);
    if (isPacked(o))
      for (const row of s.rows) {
        const ls = s.letters.slice(row.first, row.first + row.count);
        const ws = ls.map((l, j) => lerp(l.thin, l.bold, f[row.first + j]));
        const total = ls.reduce((a, l, j) => a + l.pre + ws[j], 0);
        const k = Math.min(1, row.room / Math.max(1e-6, total));
        let x = row.mid - (total * k) / 2;
        ls.forEach((l, j) => {
          x += l.pre * k;
          slots[row.first + j] = { x, w: ws[j] * k };
          squeeze[row.first + j] = k;
          x += ws[j] * k;
        });
      }
    if (o.wave.axis === 'width')
      for (const row of s.rows) {
        const ls = s.letters.slice(row.first, row.first + row.count);
        const want = ls.map(
          (l, k) => l.w * (1 + o.wave.stretch * f[row.first + k]),
        );
        const k =
          ls.reduce((a, l) => a + l.w, 0) /
          Math.max(
            1e-6,
            want.reduce((a, b) => a + b, 0),
          );
        let shift = 0;
        ls.forEach((l, j) => {
          const i = row.first + j;
          slots[i] = { x: l.x + shift, w: want[j] * k };
          shift += want[j] * k - l.w;
        });
      }
    return s.letters.map((l, i): LetterPose => {
      const v = f[i];
      const weight =
        o.wave.axis === 'width' ? o.weight.bold : o.weight.thin + span * v;
      const natural = lerp(l.thin, l.bold, o.wave.axis === 'width' ? 1 : v);
      const slot = slots[i];
      const scaleX =
        o.wave.axis === 'width'
          ? slot.w / Math.max(1e-6, l.bold)
          : o.wave.axis === 'both'
            ? Math.min(1.6, slot.w / Math.max(1e-6, natural))
            : squeeze[i];
      const drawn = natural * scaleX;
      const skew = o.wave.slant * v;
      const extra = s.size * Math.abs(lean * v);
      const y = s.rows[l.row].y;
      const left = slot.x + (slot.w - drawn) / 2;
      // the box it fills, leaning about its middle, then scaled with the screen
      const bx = left - extra / 2;
      const sx = (x: number) => s.cx + (x - s.cx) * scale;
      const sy = (yy: number) => s.cy + (yy - s.cy) * scale;
      return {
        ch: l.ch,
        x: sx(bx),
        y: sy(y),
        w: (drawn + extra) * scale,
        h: s.size * scale,
        left,
        top: y,
        drawn,
        size: s.size,
        weight,
        scaleX,
        skew,
        scale,
        cx: s.cx,
        cy: s.cy,
        opacity,
        hero: l.hero,
        f: v,
      };
    });
  });
};

/**
 * What the style draws at song time t, in frame pixels: one box a letter that shows, the box it fills then (its
 * width at that weight, its stretch, its lean and the screen's scale applied); [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  lettersAt(p, t).map(l => ({ x: l.x, y: l.y, w: l.w, h: l.h, text: l.ch }));
