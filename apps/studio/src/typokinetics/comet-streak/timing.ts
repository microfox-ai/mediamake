// comet-streak's words, screens and comet times: pure, so the screens and the hits can be worked out
// (and tested) without a page. Measuring is passed in.
import type { LyricLine } from '../../kit/manifest.ts';
import type { Hit, Region } from '../types.ts';

export type CometColours = { word: string; hero: string; glow: string; tail: string; spark: string; flare: [string, string] };

export type CometOptions = {
  /** Every word's size, px; the hero is `heroScale` × that. */
  size: number;
  heroScale: number;
  /** Words kept as written (names, "I"); every other word is lower case. */
  keepCase: string[];
  /** Every word as the lyrics write it (its capitals), `keepCase` aside. */
  asWritten: boolean;
  /**
   * When not empty: every word gets a capital except these small joining words (lower case); a screen's first
   * word, every hero word, and a "the" leading into the screen's closing hero ("The Bow") always get one.
   * `keepCase` words stay as written.
   */
  titleCase: string[];
  comet: {
    /** The head's speed, px/s. */
    speed: number;
    /** How far left of the hero the head is first seen, px. */
    approach: number;
    /** The tail's longest, px. */
    tail: number;
    /** Seconds a grain takes to settle into its letter. */
    settle: number;
    /** The sparkle's heat haze: how far it pushes the dust, px (0 for none), and its sideways blur, px. */
    haze: number;
    hazeBlur: number;
  };
  /** A screen of at most this many words that has a hero is all hero (one comet for the whole phrase); 0 for none. */
  wholeHero: number;
  /** A screen whose next screen starts more than this many seconds after it ends empties in between. */
  gap: number;
  /** Seconds a screen stays after its last word when it empties. */
  hold: number;
  colours?: CometColours;
  /** A Google font as mediamake names it ('RacingSansOne', 'Roboto:600'). Unset: the video's highlight font, else DEFAULT_FONT. */
  font?: string;
};

export const DEFAULT_FONT = 'SairaExtraCondensed:900';

export const COMET_DEFAULTS: CometOptions = {
  size: 112,
  heroScale: 1.12,
  keepCase: [],
  asWritten: false,
  titleCase: [],
  comet: { speed: 11000, approach: 320, tail: 720, settle: 0.08, haze: 24, hazeBlur: 3.4 },
  wholeHero: 2,
  gap: 1.2,
  hold: 0.45,
  colours: { word: '#eef1f6', hero: '#ffffff', glow: '#3b7bff', tail: '#5aa2ff', spark: '#bfe0ff', flare: ['#ffbf3c', '#ff6a1c'] },
};

/** Options as a score gives them (any field, `comet` and `colours` in part) over the defaults. */
export type CometOptionsInput = Partial<Omit<CometOptions, 'comet' | 'colours'>> & {
  comet?: Partial<CometOptions['comet']>;
  colours?: Partial<CometColours>;
};

/** The defaults with `o` over them; `comet` and `colours` merge field by field, so a score may give one of them in part. */
export const cometOptions = (o?: CometOptionsInput | Record<string, unknown>): CometOptions => {
  const given = (o ?? {}) as CometOptionsInput;
  return {
    ...COMET_DEFAULTS,
    ...given,
    comet: { ...COMET_DEFAULTS.comet, ...given.comet },
    colours: { ...COMET_DEFAULTS.colours!, ...given.colours },
  };
};

/** A small seeded random, so every render of a frame draws the same grains. */
export const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
};
export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** 'Roboto:600:italic' → its parts; no weight given, none is asked for. */
export const fontName = (name: string): { importName: string; weight?: number; style: 'normal' | 'italic' } => {
  const [importName, weight, style] = name.split(':');
  return { importName, weight: weight ? Number(weight) : undefined, style: style === 'italic' ? 'italic' : 'normal' };
};

export type Measure = (text: string, size: number) => number;
type Unit = { text: string; start: number; hero: boolean; size: number; width: number };
export type Placed = Unit & { x: number; baseline: number; row: number };
export type Screen = { id: string; units: Placed[]; appear: number; leave: number; fadeOut: number };

/** Seconds before its first syllable a hero stands whole. */
export const LEAD = 0.03;

/**
 * The comet's times for a hero unit, worked back from the hero standing whole at `start - LEAD`: the last grain
 * settles then, so the head passed the last letter `settle` before, the first letter `width / speed` before that,
 * and came into view `approach / speed` earlier still.
 */
export const cometTimes = (u: { start: number; width: number }, speed: number, approach: number, settle: number) => {
  const atRight = u.start - LEAD - settle;
  const atLeft = atRight - u.width / speed;
  return { t0: atLeft - approach / speed, atLeft, atRight };
};

/** Which words are heroes: the <b>…</b> spans of the line's htmlText, in word order. */
const heroFlags = (line: LyricLine): boolean[] => {
  const html = ((line.metadata ?? {}) as { htmlText?: string }).htmlText ?? '';
  const flags: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const _ of part.split(/\s+/).filter(Boolean)) flags.push(bold);
  }
  return flags;
};

/** The line's timed words; a line without word times has its text spread evenly over its own time. */
const wordsOf = (line: LyricLine): { text: string; start: number }[] => {
  if (line.words.length) return line.words;
  const texts = line.text.split(/\s+/).filter(Boolean);
  const step = (line.end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step }));
};

/** The line's units: its words as shown (case, quote marks), a run of hero words joined into one hero. */
const unitsOf = (line: LyricLine, o: CometOptions): Unit[] => {
  const flags = heroFlags(line);
  const lineWords = wordsOf(line);
  const keep = new Set(o.keepCase);
  const small = o.titleCase.length ? new Set(o.titleCase.map(w => w.toLowerCase())) : null;
  // a short screen with a hero ("Draw it!") is all hero: the whole command comes in on one comet
  const whole = lineWords.length <= o.wholeHero && flags.some(Boolean);
  const words = lineWords.map((w, k) => {
    // quote marks off, but the apostrophe of a clipped word stays ('Cause)
    const bare = w.text.replace(/^(?:["“”‘]|'(?!(?:cause|em|til|bout|round)\b))+/iu, '').replace(/[.,!?;:"“”]+$/u, '');
    let text = o.asWritten || keep.has(bare) ? bare : bare.toLowerCase();
    if (small && !keep.has(bare)) {
      const lower = bare.toLowerCase();
      // "Who holds the bow" → "Who Holds The Bow": a "the" whose every following word is the hero
      const leadsHero = lower === 'the' && k + 1 < lineWords.length && lineWords.slice(k + 1).every((_, j) => flags[k + 1 + j]);
      text = k === 0 || flags[k] || leadsHero || !small.has(lower) ? bare.replace(/\p{L}/u, c => c.toUpperCase()) : lower;
    }
    return { text, start: w.start, hero: whole || (flags[k] ?? false) };
  });
  // a run of hero words is one hero, shot in by one comet
  const units: Unit[] = [];
  for (const w of words) {
    if (!w.text) continue;
    const last = units[units.length - 1];
    if (w.hero && last?.hero) last.text += ` ${w.text}`;
    else units.push({ text: w.text, start: w.start, hero: w.hero, size: 0, width: 0 });
  }
  return units;
};

/** Units in rows: the fewest rows that fit `maxWidth`, balanced so the longest row is as short as it can be. */
const rowsOf = (units: Unit[], space: number, maxWidth: number): Unit[][] => {
  const widthOf = (r: Unit[]) => r.reduce((s, u) => s + u.width, 0) + space * (r.length - 1);
  if (widthOf(units) <= maxWidth || units.length === 1) return [units];
  let best: Unit[][] = [units];
  let bestW = Infinity;
  for (let i = 1; i < units.length; i++) {
    const rows = [units.slice(0, i), units.slice(i)];
    const w = Math.max(...rows.map(widthOf));
    if (w < bestW) [best, bestW] = [rows, w];
  }
  if (bestW <= maxWidth || units.length < 3) return best;
  for (let i = 1; i < units.length - 1; i++)
    for (let j = i + 1; j < units.length; j++) {
      const rows = [units.slice(0, i), units.slice(i, j), units.slice(j)];
      const w = Math.max(...rows.map(widthOf));
      if (w < bestW) [best, bestW] = [rows, w];
    }
  return best;
};

/**
 * The room kept free inside each edge of the region, px: the words sit inside it, and what spills past a word (its
 * glow, the flare, the strike's ghosts, the jolt, the comet's tail) fades out across it instead of being cut. Half
 * a word's size, and never more than a quarter of the region's width or height.
 */
export const edgeMargin = (region: Region, o: CometOptions): number => Math.min(o.size * 0.5, region.width / 4, region.height / 4);

/** The region less the margin on every side: where the words are placed. */
export const innerBox = (region: Region, o: CometOptions): Region => {
  const m = edgeMargin(region, o);
  return { x: region.x + m, y: region.y + m, width: region.width - 2 * m, height: region.height - 2 * m };
};

/**
 * A screen a line, its rows centred in the region's inner box: a long line wraps into balanced rows, a row still
 * too wide shrinks to fit, and a block too tall for the box shrinks as a whole. A screen cuts to the next as it
 * comes and empties over a gap of more than `gap` seconds.
 */
export const planScreens = (lines: LyricLine[], region: Region, o: CometOptions, measure: Measure): Screen[] => {
  const { speed, approach, settle } = o.comet;
  const box = innerBox(region, o);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const maxWidth = box.width;
  const planned: { screen: Screen; end: number }[] = [];
  let prevLastStart = -Infinity;
  for (const line of lines) {
    const units = unitsOf(line, o);
    if (!units.length) continue;
    for (const u of units) {
      u.size = u.hero ? o.size * o.heroScale : o.size;
      u.width = measure(u.text, u.size);
    }
    const space = measure(' ', o.size);
    const rows = rowsOf(units, space, maxWidth);
    const pitch = o.size * o.heroScale * 1.04;
    // the whole block shrinks when its rows are taller than the box
    const tall = Math.min(1, box.height / (rows.length * pitch));
    const placed: Placed[] = [];
    rows.forEach((row, r) => {
      const rowW = row.reduce((s, u) => s + u.width, 0) + space * (row.length - 1);
      // a single unit wider than the space shrinks to fit
      const fit = Math.min(1, maxWidth / rowW) * tall;
      let x = cx - (rowW * fit) / 2;
      const baseline = cy + ((r - (rows.length - 1) / 2) * pitch + o.size * 0.3) * tall;
      for (const u of row) {
        const w = u.width * fit;
        placed.push({ ...u, size: u.size * fit, width: w, x, baseline, row: r });
        x += w + space * fit;
      }
    });
    const firstStart = Math.min(...placed.map(u => (u.hero ? cometTimes(u, speed, approach, settle).t0 : u.start - 0.05)));
    const notBefore = prevLastStart + 0.08;
    planned.push({ screen: { id: line.id, units: placed, appear: Math.max(firstStart, notBefore), leave: Infinity, fadeOut: 0.035 }, end: line.end });
    const words = wordsOf(line);
    prevLastStart = words[words.length - 1].start;
  }
  planned.forEach(({ screen: s, end }, i) => {
    const next = planned[i + 1]?.screen;
    // gone just as the next comes in: a comet flying in over a half-faded screen reads as a mess
    if (next && next.appear - end <= o.gap) s.leave = next.appear - s.fadeOut;
    else [s.leave, s.fadeOut] = [end + o.hold, 0.22];
  });
  return planned.map(p => p.screen);
};

/** One hit a hero unit, when its comet lands (the head past its last letter), strength 1. */
export const cometHits = (lines: LyricLine[], options: CometOptions): Hit[] => {
  const o = cometOptions(options);
  return lines.flatMap(line =>
    unitsOf(line, o)
      .filter(u => u.hero)
      .map(u => ({ t: cometTimes({ start: u.start, width: 0 }, o.comet.speed, o.comet.approach, o.comet.settle).atRight, strength: 1, lineId: line.id })),
  );
};
