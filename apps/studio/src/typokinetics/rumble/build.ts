/**
 * rumble's screens, worked out from the lines: pure, so the screens, the inversion and the hits can be worked out (and
 * tested) without a page.
 *
 *   - a word a screen, cut on the word's onset (snapped to the song's 16th grid when within 45 ms, when the song has
 *     bars), a frame early; a word that would last under 7 frames shares its screen with the next one ("IN THE"), so
 *     nothing flashes by unread; in a verse a screen carries the phrase up to its hero word; a line's last word holds
 *     to its sung end;
 *   - every screen in a different hand from its neighbour (fat after thin, block after script), never the same hand
 *     twice running for a repeated word; size follows stress; long words stack in rows of 2–3 letters;
 *   - motion only inside a screen, stepped per frame: a size pop, a pencil-outline build, a zoom through, hatching
 *     burying the last word before a rest, a climb; a long-held word spelled letter by letter, then the whole word;
 *   - the ink state (light letters, which the video shows over a dark picture): the choruses and the hero words, or
 *     the stretches the direction gives. The style draws no ground of its own: the video turns its picture.
 *     No state lasts under 5 frames, so it never flips more than 3 times a second (photosensitivity), outside a
 *     strobe the direction gives.
 *
 * Boxes are fractions of the region, kept inside it with an edge margin for what spills past a box (strokes, wobble).
 */
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import type { GlyphFont } from '../../mediamake/glyphs.ts';
import { sectionOf } from '../sections.ts';
import { hash, rng as sharedRng } from '../random.ts';
import type { Hit, PictureWant, Region } from '../types.ts';
import { ARROWS, ICONS, ICON_CHARS, type Box, type Doodle, type Screen, type StyleName } from './styles.ts';

export { ARROWS };

/** The build's frame clock: every frame count below (and `inv`) is at this rate. */
export const FPS = 30;

export type RumbleDirection = {
  /** A title lockup before the first line: its first word spelled a beat a letter, then word by word, then all of it. */
  title?: { text: string; from: number; to: number };
  /** Stretches held in the inverted state (song seconds). Given, they replace the inversion worked out from the
   *  choruses, the hero words and the spelled letters; the title's, the devices' and the chains' flips still go over them. */
  black?: { from: number; to: number }[];
  /** Only when the person asked for it: from `from` to `to` the state loops through `loop` (0 paper, 1 ink, 2 the
   *  third state), a value a frame. The only place a state may last under 5 frames. */
  strobe?: { from: number; to: number; loop: number[] };
  /** Drawn devices on instrumental hits, on paper (inverted when the stretch is). */
  devices?: { at: number; to: number; doodle: Doodle }[];
  /** Song seconds of the big hits: given, they are the style's hits instead of the hero words. */
  impacts?: number[];
  /** Words that, when sung several times in a row ("fear, fear, fear"), get a screen each, and those screens take
   *  turns: the first inverted, the next not, and so on. With no direction there are none. */
  chains?: string[];
  /** By screen id (line id + ':' + word index), overriding what was worked out. */
  screens?: Record<string, Partial<Screen>>;
  /** Song seconds the icon slots are bounded by (else the first line's start to the last line's end). */
  icons?: { from: number; to: number };
};
export type RumbleOptions = {
  /** The letters while the picture is as it is. */
  ink: string;
  /** Inside outlined, bubble and 3D letters while the picture is as it is. */
  paper: string;
  /** The letters while the picture is inverted. */
  invertedInk: string;
  /** Inside outlined, bubble and 3D letters while the picture is inverted. */
  invertedPaper: string;
  allCaps: boolean;
  /** 'words': the words and their icon rows; 'side icons': only the icons of words too quick to carry one, for a
   *  second layer beside the words. */
  draws: 'words' | 'side icons';
  direction?: RumbleDirection;
};

/** Near-black letters in the paper state and light ones in the ink state (`paper` colours only inside outlined, bubble
 * and 3D letters); every word in capitals. */
export const RUMBLE_DEFAULTS: RumbleOptions = {
  ink: '#0b0b0b', paper: '#e4e0d6', invertedInk: '#efe7dc', invertedPaper: '#1d1612', allCaps: true, draws: 'words',
};

/** A direction as given: an object, or its JSON as text (the card's text option); empty text is none. */
const directionOf = (d: unknown): RumbleDirection | undefined => {
  if (typeof d !== 'string') return d as RumbleDirection | undefined;
  if (!d.trim()) return undefined;
  try {
    return JSON.parse(d) as RumbleDirection;
  } catch (e) {
    throw new Error(`rumble: the direction option is not valid JSON (${(e as Error).message})`);
  }
};

/** The defaults with `o` over them; `direction` is taken whole (it has no defaults to merge into), read from JSON
 *  when it is given as text. */
export const rumbleOptions = (o?: Partial<RumbleOptions> | Record<string, unknown>): RumbleOptions => {
  const merged = { ...RUMBLE_DEFAULTS, ...(o as Partial<RumbleOptions>) };
  const direction = directionOf(merged.direction);
  if (direction === undefined) delete merged.direction;
  else merged.direction = direction;
  return merged;
};

type ManifestLike = Pick<Manifest, 'sections'> & {
  beats: { bpm?: number | null; list: ({ t: number } | number)[]; downbeats?: number[] };
  onsets?: Manifest['onsets'];
  envelopes?: Manifest['envelopes'];
  audio?: { duration?: number };
};

export type Rumble = {
  screens: Screen[];
  /** Icons drawn beside the words (by a 'side icons' layer): a slot whose words are all too quick for an icon row. */
  sideIcons: Screen[];
  /** One state a frame at FPS: 0 = paper, 1 = ink (inverted), 2 = the strobe's third state. */
  inv: Uint8Array;
};

export const stateAt = (r: Rumble, t: number): 0 | 1 | 2 => r.inv[Math.max(0, Math.min(r.inv.length - 1, Math.round(t * FPS)))] as 0 | 1 | 2;

// ------------------------------------------------------------------------------------------------ outlines

type Outline = { d: string; w: number };
const ICON_SET = new Set(ICON_CHARS);

/** A character's outline: an arrow as drawn; an icon from the icon font, or nothing; a letter in the font as written,
 *  else in the other case, else the font's '?'. */
export const glyphOf = (font: GlyphFont | undefined, ch: string, icons?: GlyphFont): Outline | undefined => {
  if (ARROWS[ch]) return ARROWS[ch];
  if (ICON_SET.has(ch)) return icons?.glyphs[ch];
  const g = font?.glyphs ?? {};
  return g[ch] ?? g[ch.toUpperCase()] ?? g[ch.toLowerCase()] ?? g['?'];
};

const boundsCache = new Map<string, [number, number, number, number]>();
/** The exact box [x0, y0, x1, y1] of an outline's path (absolute M L Q C Z commands, as opentype.js writes them). */
export const pathBounds = (d: string): [number, number, number, number] => {
  const hit = boundsCache.get(d);
  if (hit) return hit;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  };
  // the extremes of a quadratic or cubic between its ends, one axis at a time
  const quadAt = (a: number, b: number, c: number, t: number) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
  const cubAt = (a: number, b: number, c: number, e: number, t: number) =>
    (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * e;
  const quadTs = (a: number, b: number, c: number) => {
    const den = a - 2 * b + c;
    return den === 0 ? [] : [(a - b) / den].filter(t => t > 0 && t < 1);
  };
  const cubTs = (a: number, b: number, c: number, e: number) => {
    const qa = -a + 3 * b - 3 * c + e, qb = 2 * (a - 2 * b + c), qc = b - a;
    if (Math.abs(qa) < 1e-9) return qb === 0 ? [] : [-qc / qb].filter(t => t > 0 && t < 1);
    const disc = qb * qb - 4 * qa * qc;
    if (disc < 0) return [];
    const s = Math.sqrt(disc);
    return [(-qb + s) / (2 * qa), (-qb - s) / (2 * qa)].filter(t => t > 0 && t < 1);
  };
  const tokens = d.match(/[MLQCZ]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  let i = 0, cmd = '', px = 0, py = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i])) cmd = tokens[i++].toUpperCase();
    if (cmd === 'Z') continue;
    if (cmd === 'M' || cmd === 'L') {
      px = num(); py = num(); add(px, py);
    } else if (cmd === 'Q') {
      const cx = num(), cy = num(), x = num(), y = num();
      for (const t of quadTs(px, cx, x)) add(quadAt(px, cx, x, t), quadAt(py, cy, y, t));
      for (const t of quadTs(py, cy, y)) add(quadAt(px, cx, x, t), quadAt(py, cy, y, t));
      add(x, y); px = x; py = y;
    } else if (cmd === 'C') {
      const ax = num(), ay = num(), bx = num(), by = num(), x = num(), y = num();
      for (const t of [...cubTs(px, ax, bx, x), ...cubTs(py, ay, by, y)]) add(cubAt(px, ax, bx, x, t), cubAt(py, ay, by, y, t));
      add(x, y); px = x; py = y;
    } else i++;
  }
  const b: [number, number, number, number] = x0 === Infinity ? [0, 0, 0, 0] : [x0, y0, x1, y1];
  boundsCache.set(d, b);
  return b;
};

// ------------------------------------------------------------------------------------------------ helpers

export { hash };
/** The shelf's seeded random; a seed of 0 counts as 1, so every screen's seed gives the numbers it always has. */
export const rng = (seed: number) => sharedRng(seed >>> 0 || 1);
/** The word as drawn: letters, digits and ' ? ! & -; every other mark off, and a hyphen at either end. */
const clean = (w: string) => w.replace(/[^\p{L}\p{N}\p{M}'?!&-]/gu, '').replace(/^-+|-+$/g, '');
const key = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}\p{M}']/gu, '');
const heroesOf = (html?: string) => {
  const out = new Set<string>();
  for (const m of (html ?? '').matchAll(/<b>(.*?)<\/b>/g)) for (const w of m[1].split(/\s+/)) if (w) out.add(key(w));
  return out;
};

/** Rows of 2–3 letters, broken by letter count. */
const stack = (word: string, R: () => number) => {
  const chars = [...word];
  const L = chars.length;
  const sizes =
    L <= 3 ? [L]
    : L === 4 ? [2, 2]
    : L === 5 ? (R() < 0.5 ? [3, 2] : [2, 3])
    : L === 6 ? (R() < 0.6 ? [3, 3] : [2, 2, 2])
    : L === 7 ? ([[3, 2, 2], [2, 3, 2], [2, 2, 3]] as number[][])[Math.floor(R() * 3)]
    : L === 8 ? ([[3, 3, 2], [2, 3, 3], [3, 2, 3]] as number[][])[Math.floor(R() * 3)]
    : L === 9 ? [3, 3, 3]
    : [3, 3, 2, 2].concat(L > 10 ? [L - 10] : []);
  const rows: string[] = [];
  let i = 0;
  for (const n of sizes) {
    rows.push(chars.slice(i, i + n).join(''));
    i += n;
  }
  if (i < L) rows[rows.length - 1] += chars.slice(i).join('');
  // an apostrophe never starts a row
  for (let r = 1; r < rows.length; r++)
    if (rows[r].startsWith("'")) {
      rows[r - 1] += "'";
      rows[r] = rows[r].slice(1);
    }
  return rows.filter(Boolean).join('/');
};

// ------------------------------------------------------------------------------------------------ hands

type Family = 'block' | 'brush' | 'script' | 'thin';
const FAMILY: Partial<Record<StyleName, Family>> = {
  blockHatch: 'block', bubble: 'block', bubbleSolid: 'block', block3d: 'block', comic3d: 'block', blockOutline: 'block',
  sketch: 'block', heavyHatch: 'block', heavyBlock: 'block', roundBrush: 'block', scribbleType: 'block',
  brushCaps: 'brush', tallBrush: 'brush', dryBrush: 'brush', scratch: 'brush', graffiti: 'brush', comicCaps: 'brush', dokdoBrush: 'brush',
  fatScript: 'script', brushScript: 'script', inkBrush: 'script', chalkBrush: 'script',
  thinCaps: 'thin', thinScript: 'thin', lined: 'thin',
};
type Stress = 'hero' | 'normal' | 'small';
const POOLS: Record<Stress, StyleName[]> = {
  // the heroes in the loud hands only (block and brush caps)
  hero: ['blockHatch', 'bubble', 'heavyBlock', 'dryBrush', 'comic3d', 'graffiti', 'bubbleSolid', 'scratch', 'block3d', 'comicCaps', 'heavyHatch', 'blockOutline', 'brushCaps', 'sketch', 'roundBrush'],
  normal: ['brushCaps', 'fatScript', 'dryBrush', 'sketch', 'graffiti', 'brushScript', 'tallBrush', 'blockOutline', 'dokdoBrush', 'inkBrush', 'scratch', 'comicCaps', 'chalkBrush', 'roundBrush'],
  small: ['thinCaps', 'brushScript', 'thinScript', 'chalkBrush', 'lined', 'inkBrush', 'dokdoBrush'],
};
/** The hands painted as solid ink: only these take the accent colour. */
const FILLED = new Set<StyleName>(['brushCaps', 'tallBrush', 'dryBrush', 'scratch', 'fatScript', 'brushScript', 'roundBrush', 'thinScript', 'thinCaps', 'graffiti', 'comicCaps', 'dokdoBrush', 'chalkBrush', 'inkBrush']);
/** In a chorus every word lands in a bold hand, the heroes in the boldest filled ones. */
const CHORUS_HEROES: StyleName[] = ['comicCaps', 'dryBrush'];
const CHORUS_BOLD: StyleName[] = ['comicCaps', 'dryBrush', 'roundBrush', 'graffiti', 'bubbleSolid', 'heavyBlock'];
const SMALL = new Set(
  "a an the in on of to my me i i'm im and is it it's its we you your that that's for at so but as like out got all no don't ain't 'cause cause them their this with how what by be do are man up yeah we're he she they".split(' '),
);
const SPELL_HANDS: StyleName[] = ['comicCaps', 'blockHatch', 'bubble', 'heavyBlock', 'dryBrush', 'comic3d', 'graffiti', 'scratch'];
const VERSE_SPAN = 36; // frames: a verse phrase screen spans 1.2 s at most
/** A screen shorter than this shares itself with the next word. */
const MIN_WORD = 7;
/** No ink or paper state shorter than this (≤ 3 flips a second). */
const MIN_STATE = 5;
/** An icon row only on a screen up this long (frames): a quicker one would flash past unseen. */
const ICON_MIN_FRAMES = 14;
/** The icon slot when the song has no tempo (s); with one, two bars. */
const ICON_EVERY = 3.2;
/** Room kept free inside each edge of the region, as a share of its shorter side, for what spills past a box. */
export const EDGE = 0.04;
/** Where the two sets of bullet holes sit (fractions of the region); devices take turns. */
const HOLES: [number, number][][] = [
  [[0.22, 0.72], [0.72, 0.44], [0.2, 0.26], [0.72, 0.13], [0.27, 0.46], [0.72, 0.7], [0.5, 0.9]],
  [[0.7, 0.3], [0.3, 0.6], [0.55, 0.15], [0.25, 0.2], [0.75, 0.8], [0.45, 0.45], [0.3, 0.88]],
];

// ------------------------------------------------------------------------------------------------ the build

/** An icon slot's length (s): two bars of 4 beats when the tempo is known, else ICON_EVERY. */
export const iconSlot = (bpm?: number | null) => (bpm ? (8 * 60) / bpm : ICON_EVERY);
/** The starts of the icon slots: a grid counted from 0, from the slot holding `from` to the last one starting before `to`. */
export const iconSlots = (every: number, { from, to }: { from: number; to: number }): number[] => {
  const out: number[] = [];
  for (let k = Math.floor(from / every + 1e-9); k * every < to - 1e-9; k++) out.push(k * every);
  return out;
};

export const buildRumble = (lines: LyricLine[], m: ManifestLike, region: Region, options: RumbleOptions): Rumble => {
  const o = rumbleOptions(options);
  const dir = o.direction ?? {};
  const caps = (s: string) => (o.allCaps ? s.toUpperCase() : s);
  const f = (t: number) => Math.round(t * FPS);
  const beats = m.beats.list.map(b => (typeof b === 'number' ? b : b.t));
  // the 16th grid, only for a song with bars
  const grid: number[] = [];
  if (m.beats.downbeats?.length)
    for (let i = 0; i < beats.length - 1; i++) for (let q = 0; q < 4; q++) grid.push(beats[i] + ((beats[i + 1] - beats[i]) * q) / 4);
  const snap = (t: number) => {
    let best = t;
    let d = 0.045;
    for (const g of grid) {
      const e = Math.abs(g - t);
      if (e < d) {
        d = e;
        best = g;
      }
      if (g > t + 0.05) break;
    }
    return best;
  };
  const hits = [...(m.onsets?.kick ?? []), ...(m.onsets?.snare ?? [])].sort((a, b) => a[0] - b[0]);
  // where the voice really stops: an aligner stretches some held ends into the music. A line's last word ends when
  // the vocal stem stays under 0.12 for 0.12 s.
  const voc = m.envelopes?.series?.vocal;
  const vfps = m.envelopes?.fps ?? 50;
  const voiceEnd = (start: number, end: number) => {
    if (!voc?.length) return end;
    const need = Math.ceil(0.12 * vfps);
    let run = 0;
    for (let i = Math.ceil((start + 0.15) * vfps); i < Math.min(voc.length, Math.ceil(end * vfps)); i++) {
      run = voc[i] < 0.12 ? run + 1 : 0;
      if (run >= need) return Math.max(start + 0.15, (i - need) / vfps);
    }
    return end;
  };

  const lastEnd = Math.max(
    m.audio?.duration ?? 0,
    m.sections.length ? m.sections[m.sections.length - 1].to : 0,
    ...lines.map(l => l.end + 3),
    dir.title?.to ?? 0,
    dir.strobe?.to ?? 0,
    ...(dir.devices ?? []).map(d => d.to + 1),
    ...(dir.black ?? []).map(b => b.to),
  );
  const N = f(lastEnd) + 2;
  const flip: [number, number][] = []; // frame ranges that flip ink ↔ paper (the title's, the devices', the chains')
  const derivedFlip: [number, number][] = []; // the hero words' and the spelled letters' (when no black is given)
  const chorusSpans = new Map<number, [number, number]>(); // chorus line → its screen frames
  const screens: Screen[] = [];
  const keysOf = new Map<Screen, string[]>(); // a word screen → its words, for the icons
  let prevEnd = 0;

  // ---- the title: a ring, the first word a beat a letter, each other word two beats, the lockup built and buried,
  // then shrinking away
  const titleWords = caps(dir.title?.text ?? '').split(/\s+/).filter(Boolean);
  if (dir.title && titleWords.length) {
    const { from, to } = dir.title;
    const words = titleWords;
    const plain = (w: string) => w.replace(/[\^↓]/g, '');
    const first = [...plain(words[0] ?? '')];
    const spell = first.length > 0 && first.length <= 7;
    const beat = m.beats.bpm ? 60 / m.beats.bpm : 0.4;
    // in beats: the ring, the letters (or the first word), the other words, the shortest lockup, the shrink
    const parts = [1.2, ...(spell ? first.map(() => 1) : [2]), ...words.slice(1).map(() => 2)];
    const need = (parts.reduce((a, b) => a + b, 0) + 1 + 0.875) * beat;
    const k = Math.min(1, (to - from) / need);
    const at: number[] = [from];
    for (const p of parts) at.push(at[at.length - 1] + p * beat * k);
    const shrink = to - 0.875 * beat * k;
    const lockup = at[at.length - 1];
    const ringN = Math.max(1, f(at[1]) - f(from));
    screens.push({
      id: 'title-ring', from, to: at[1], doodle: 'ring',
      box: Array.from({ length: ringN }, (_, i) => {
        const q = (i + 1) / ringN;
        return [0.5, 0.5, 0.06 + 0.9 * q, 0.035 + 0.5 * q] as Box;
      }),
    });
    let slot = 1;
    if (spell)
      first.forEach((c, i) => {
        screens.push({ id: `title-${c}${i}`, from: at[slot], to: at[slot + 1], text: c, words: [c], style: SPELL_HANDS[(i * 2) % SPELL_HANDS.length], box: [0.5, 0.5, 0.78, 0.8] });
        slot++;
      });
    else {
      screens.push({ id: 'title-0', from: at[slot], to: at[slot + 1], text: words[0], words: [plain(words[0])], style: 'dryBrush', box: [0.5, 0.5, 0.86, 0.5] });
      slot++;
    }
    const wordAt: number[] = [];
    words.slice(1).forEach((w, i) => {
      wordAt.push(at[slot]);
      const n = f(at[slot + 1]) - f(at[slot]);
      // the word climbs a little each frame
      screens.push({
        id: `title-${i + 1}`, from: at[slot], to: at[slot + 1], text: w, words: [plain(w)], style: i % 2 === 0 ? 'block3d' : 'blockOutline',
        box: i % 2 === 0 ? [0.5, 0.5, 0.8, 0.5] : Array.from({ length: Math.max(1, n) }, (_, j) => [0.5, 0.58 - j * 0.012, 0.86, 0.42] as Box),
      });
      slot++;
    });
    const R = rng(hash(dir.title.text));
    const lockN = Math.max(1, f(shrink) - f(lockup));
    screens.push({
      id: 'title-lockup', from: lockup, to: shrink, text: words.map(w => stack(plain(w), R)).join('/'), words: words.map(plain), style: 'bubble', stage: 'oo',
      box: [0.5, 0.5, 0.86, 0.86], halo: Array.from({ length: lockN }, (_, i) => Math.max(0, (i - lockN * 0.45) / (lockN * 0.55))),
    });
    const awayN = Math.max(1, f(to) - f(shrink));
    screens.push({
      id: 'title-away', from: shrink, to, text: words.map(plain).join('/'), words: words.map(plain), style: 'graffiti',
      box: Array.from({ length: awayN }, (_, i) => {
        const s = Math.pow(0.62, i + 1);
        return [0.5, 0.5, 0.86 * s, 0.7 * s] as Box;
      }),
    });
    // ink on the first letter, on the second word and under the whole lockup
    flip.push([f(at[1]) - 1, f(at[2]) - 1]);
    if (wordAt.length) flip.push([f(wordAt[0]) - 1, f(wordAt[1] ?? lockup) - 1]);
    flip.push([f(lockup) - 1, f(to)]);
    prevEnd = f(to);
  }

  // ---- the words
  type W = { text: string; start: number; end: number; line: number; lineId: string; idx: number; last: boolean; hero: boolean; section: string; f0: number };
  const words: W[] = [];
  lines.forEach((ln, li) => {
    const heroes = heroesOf((ln.metadata as { htmlText?: string } | undefined)?.htmlText);
    const section = sectionOf(ln, m.sections) ?? '';
    ln.words.forEach((w, wi) => {
      const text = clean(w.text);
      if (!text) return;
      words.push({ text, start: w.start, end: w.end, line: li, lineId: ln.id, idx: wi, last: wi === ln.words.length - 1, hero: heroes.has(key(w.text)), section, f0: f(snap(w.start)) - 1 });
    });
  });
  const chains = new Set((dir.chains ?? []).map(key));

  // groups: a word that would last under MIN_WORD frames takes the next word of its line onto its screen. A verse
  // screen carries the phrase up to its hero word (up to 4 words, 18 letters, 1.2 s); a hero word or a repeated one
  // has its screen to itself
  const groups: W[][] = [];
  const repeated = (i: number) =>
    (i > 0 && key(words[i - 1].text) === key(words[i].text)) || (i + 1 < words.length && key(words[i + 1].text) === key(words[i].text));
  const alone = (i: number) => words[i].hero || repeated(i);
  for (let i = 0; i < words.length; ) {
    if (words[i].section === 'verse') {
      const g = [words[i]];
      let j = i + 1;
      if (!alone(i))
        while (
          j < words.length && words[j].line === g[0].line && !alone(j) &&
          (g.length < 4 || (g.length < 5 && words[j].text.replace(/[^\p{L}]/gu, '').length <= 4)) &&
          g.concat(words[j]).reduce((n, w) => n + w.text.length, 0) <= 18 &&
          words[j].f0 - g[0].f0 < VERSE_SPAN
        ) {
          g.push(words[j]);
          j++;
        }
      groups.push(g);
      i = j;
      continue;
    }
    const g = [words[i]];
    let j = i + 1;
    while (
      j < words.length && words[j].line === g[0].line && g.length < 3 &&
      words[j].f0 - g[0].f0 < MIN_WORD &&
      // a chain word keeps its own screen, so its chain can alternate
      !(chains.has(key(words[j].text)) && repeated(j)) && !(chains.has(key(g[0].text)) && repeated(i)) &&
      g.concat(words[j]).reduce((n, w) => n + w.text.length, 0) <= 13
    ) {
      g.push(words[j]);
      j++;
    }
    groups.push(g);
    i = j;
  }

  const usedFor = new Map<string, StyleName[]>();
  let prevStyle: StyleName | null = null;
  let prevFam: Family | null = null;
  let heroCount = 0;
  let repPrevBlack: boolean | null = null; // the last chain word's state

  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const w = g[g.length - 1]; // the group's last word decides how it ends
    const first = g[0];
    const nextG = groups[gi + 1];
    const R = rng(hash(`${first.line}:${first.idx}:${g.map(x => x.text).join(' ')}`));
    const k = key(w.text);
    const stress: Stress = g.some(x => x.hero) ? 'hero' : g.some(x => !SMALL.has(key(x.text))) ? 'normal' : 'small';
    const inChorus = first.section === 'chorus';

    // timing: on the onset (snapped), a frame early; the next screen cuts it; a line's last word holds to its end
    const f0 = Math.max(first.f0, prevEnd);
    const nextF0 = nextG ? nextG[0].f0 : Infinity;
    let f1: number;
    if (!w.last && nextG) f1 = Math.min(nextF0, f(w.end + 0.35));
    else {
      // a held word lasts 1.6 s at most while the voice lasts, a yeah 2.5 s
      const cap = w.start + (k === 'yeah' ? 2.5 : 1.6);
      const end = voiceEnd(w.start, Math.min(w.end, cap));
      f1 = Math.min(nextF0 - (nextF0 - f(end) > 6 ? 3 : 0), Math.max(f0 + 6, f(end + 0.12)));
    }
    // every screen readable: one cut short by the next line's first word holds MIN_WORD frames, the next waits
    if (f1 - f0 < MIN_WORD) f1 = f0 + MIN_WORD;
    prevEnd = f1;
    const n = f1 - f0;
    const gapAfter = (nextG ? nextF0 : f1 + 60) - f1;
    if (inChorus) {
      const span = chorusSpans.get(first.line);
      chorusSpans.set(first.line, span ? [Math.min(span[0], f0), Math.max(span[1], f1)] : [f0, f1]);
    }

    // the hand: from the stress's pool, a different family from the last screen, never this word's recent hands
    const recent = usedFor.get(k) ?? [];
    const pool = inChorus ? (stress === 'hero' ? CHORUS_HEROES : CHORUS_BOLD) : POOLS[stress];
    const startAt = Math.floor(R() * pool.length);
    // with every hand of the pool used up, at least not the last screen's
    let style: StyleName = pool[startAt] === prevStyle ? pool[(startAt + 1) % pool.length] : pool[startAt];
    for (let j = 0; j < pool.length; j++) {
      const s = pool[(startAt + j) % pool.length];
      if (s === prevStyle || recent.includes(s)) continue;
      if (!inChorus && FAMILY[s] === prevFam && j < pool.length - 1) continue;
      style = s;
      break;
    }
    const fam = FAMILY[style] ?? 'brush';
    usedFor.set(k, [style, ...recent].slice(0, 4));
    prevStyle = style;
    prevFam = fam;

    // the words on the screen; a single long word stacked; two or more words a word a row
    const shown = g.map(x => caps(x.text));
    let text = shown.join('/');
    const letters = text.replace(/[^\p{L}\p{N}]/gu, '').length;
    const single = g.length === 1;
    const stacks =
      single &&
      (stress === 'hero' ? letters >= 4 && (fam === 'block' || fam === 'brush' || letters >= 7)
      : stress === 'normal' ? letters >= 6 && (fam === 'block' || fam === 'brush' ? R() < 0.7 : letters >= 8)
      : false);
    if (stacks) text = stack(text, R);
    const rows = text.split('/').length;

    // the box: size by stress, a little off centre; two or three words fill the column's width
    const cx = 0.5 + (R() * 2 - 1) * (stress === 'small' ? 0.1 : 0.05);
    const cy = 0.5 + (R() * 2 - 1) * (stress === 'small' ? 0.16 : 0.08);
    let box: Box;
    const isRepeat = g.length === 1 && repeated(words.indexOf(first));
    if (!single) box = [0.5, cy, 0.86, Math.min(0.86, 0.14 + 0.24 * rows)];
    else if (stress === 'hero') box = rows > 1 ? [cx, cy, 0.88, Math.min(0.9, 0.5 + 0.12 * rows)] : [cx, cy, 0.92, letters <= 3 ? 0.42 : 0.34];
    else if (stress === 'normal') box = rows > 1 ? [cx, cy, 0.8, Math.min(0.78, 0.38 + 0.1 * rows)] : [cx, cy, Math.min(0.88, 0.22 + 0.11 * letters), 0.3];
    else box = [cx, cy, Math.min(0.75, 0.24 + 0.11 * letters), 0.22];
    const rot = single && stress !== 'small' && R() < 0.15 ? (R() < 0.5 ? -1 : 1) * (8 + R() * 6) : undefined;

    // a long-held word is spelled out: a letter a screen in loud hands, then the whole word buried
    const plainLetters = [...w.text.replace(/[^\p{L}]/gu, '')];
    if (single && n >= 40 && plainLetters.length >= 3 && plainLetters.length <= 7) {
      let t = f0;
      plainLetters.forEach((c0, ci) => {
        const c = caps(c0);
        screens.push({ id: `${w.lineId}:${w.idx}:${c}${ci}`, line: w.lineId, hero: stress === 'hero' && ci === 0, from: t / FPS, to: (t + 6) / FPS, text: c, words: [c], style: SPELL_HANDS[(ci + w.line) % SPELL_HANDS.length], box: [0.5, 0.5, 0.78, 0.82] });
        // ink on every other letter, a letter long (not in a chorus, which is inverted already)
        if (ci % 2 === 0 && !inChorus) derivedFlip.push([t, t + 6]);
        t += 6;
      });
      const rest = f1 - t;
      if (rest >= 4)
        screens.push({
          id: `${w.lineId}:${w.idx}`, line: w.lineId, from: t / FPS, to: f1 / FPS, text: stack(caps(w.text), R), words: [caps(w.text)], style, box: [0.5, 0.5, 0.86, 0.82],
          halo: Array.from({ length: rest }, (_, j) => Math.max(0, (j - rest * 0.4) / (rest * 0.6))),
        });
      continue;
    }

    const sc: Screen = { id: `${first.lineId}:${first.idx}`, line: first.lineId, from: f0 / FPS, to: f1 / FPS, text, words: shown, style, box, rot };
    if (stress === 'hero') sc.hero = true;
    // a chorus hero in a filled hand takes the accent colour on ink
    if (inChorus && stress === 'hero' && FILLED.has(style)) sc.accent = true;
    keysOf.set(sc, g.map(x => key(x.text)));
    if (stress === 'small' && R() < 0.3) sc.grey = 0.8;

    // motion inside the screen, stepped a frame at a time
    const roll = R();
    if (n >= 5 && (stress === 'hero' || (stress === 'normal' && roll < 0.35))) {
      if (w.last && gapAfter >= 6 && stress === 'hero' && roll < 0.5) {
        // bury: hatching grows behind it until the letters are holes in it
        sc.halo = Array.from({ length: n }, (_, j) => Math.min(1, Math.max(0, (j - 1) / Math.max(1, n - 2))) ** 1.4);
      } else if (w.last && gapAfter >= 4 && roll < 0.8) {
        // zoom through: the last frames grow to fill the region
        sc.box = Array.from({ length: n }, (_, j) => {
          const s = Math.pow(1.28, Math.max(0, j - (n - 4)));
          return [box[0], box[1], box[2] * s, box[3] * s] as Box;
        });
      } else if (roll < 0.33) {
        // size pop: medium, small, medium, large…
        const steps = [0.8, 0.6, 0.85, 1, 1, 0.92];
        sc.box = Array.from({ length: n }, (_, j) => {
          const s = steps[Math.min(j, steps.length - 1)];
          return [box[0], box[1], box[2] * s, box[3] * s] as Box;
        });
      } else if (roll < 0.6 && n >= 6 && !inChorus) {
        // build: a pencil outline first, then the hand in full (not in a chorus: its words land bold at once)
        sc.stage = 'oo';
      } else if (stress === 'normal') {
        // climb a little each frame
        sc.box = Array.from({ length: n }, (_, j) => [box[0], box[1] - 0.02 * j, box[2], box[3]] as Box);
      }
    }
    screens.push(sc);

    // ink that stays: a hero word inverts from its hardest hit to its end — every line-end hero and every other one
    // besides (the origin's rule, Pump It Up's: the count takes in the chorus heroes too, though a chorus is
    // inverted already and none of its words flips)
    let heroFlipped = false;
    if (stress === 'hero' && n >= 4) heroCount++;
    if (stress === 'hero' && n >= 4 && !inChorus) {
      // inside a chain the alternation below decides; only the chain's first word inverts here
      const midChain = isRepeat && repPrevBlack !== null;
      if ((w.last || heroCount % 2 === 0) && !midChain) {
        const inside = hits.filter(([t]) => t >= (f0 + 1) / FPS && t <= (f1 - MIN_STATE) / FPS);
        const best = inside.sort((a, b) => b[1] - a[1])[0];
        // a repeated word's ink starts with the word, so its chain alternates word by word
        const from = best && !isRepeat ? f(best[0]) - 1 : f0;
        derivedFlip.push([from, Math.max(f1, from + MIN_STATE)]);
        heroFlipped = !dir.black;
      }
    }
    // a chain: the repeats of a chain word go ink, paper, ink… a word at a time (outside a chorus)
    if (!inChorus && isRepeat && chains.has(k)) {
      const inked: boolean = heroFlipped ? true : repPrevBlack === null ? true : !repPrevBlack;
      if (inked && !heroFlipped) flip.push([f0, Math.max(f1, f0 + MIN_STATE)]);
      repPrevBlack = inked;
    } else repPrevBlack = null;
  }

  // ---- an icon every two bars: in each slot, the longest screen with a word that has one (not one of the last two
  // icons), as a row under its words; when every such word of the slot is too quick, its icon goes beside the words
  const recentIcons: string[] = [];
  const sideIcons: Screen[] = [];
  const iconOf = (s: Screen) => (keysOf.get(s) ?? []).map(k => ICONS[k]).find(Boolean);
  const fresh = (s: Screen) => {
    const icon = iconOf(s);
    return !!icon && !recentIcons.includes(icon);
  };
  const remember = (icon: string) => {
    recentIcons.unshift(icon);
    recentIcons.length = Math.min(recentIcons.length, 2);
  };
  const every = iconSlot(m.beats.bpm);
  for (const slot of iconSlots(every, dir.icons ?? { from: lines.length ? Math.min(...lines.map(l => l.start)) : 0, to: lines.length ? Math.max(...lines.map(l => l.end)) : 0 })) {
    const inSlot = (s: Screen) => keysOf.has(s) && s.from >= slot && s.from < slot + every;
    const pick = screens
      .filter(s => inSlot(s) && f(s.to) - f(s.from) >= ICON_MIN_FRAMES && (s.text ?? '').split('/').length <= 3 && fresh(s))
      .sort((a, b) => b.to - b.from - (a.to - a.from))[0];
    if (!pick) {
      const quick = screens.find(s => inSlot(s) && fresh(s));
      if (!quick) continue;
      const icon = iconOf(quick)!;
      remember(icon);
      const n = Math.round(0.7 * FPS);
      // popping in: small, large, settled
      const steps = [0.7, 1.1, 1.0];
      sideIcons.push({
        id: `icon-${slot.toFixed(1)}`, line: quick.line, from: quick.from, to: quick.from + n / FPS, text: icon, words: [icon], style: quick.style,
        box: Array.from({ length: n }, (_, j) => {
          const k = steps[Math.min(j, steps.length - 1)];
          return [0.5, 0.5, 0.8 * k, 0.8 * k] as Box;
        }),
      });
      continue;
    }
    const icon = iconOf(pick)!;
    remember(icon);
    pick.text = `${pick.text}/${icon}`;
    // the screen grows to hold the row
    const grow = (b: Box): Box => [b[0], Math.min(0.62, Math.max(0.42, b[1])), Math.max(b[2], 0.72), Math.min(0.9, Math.max(b[3] * 1.5, 0.62))];
    const b = pick.box ?? ([0.5, 0.5, 0.8, 0.5] as Box);
    pick.box = Array.isArray(b[0]) ? (b as Box[]).map(grow) : grow(b as Box);
  }

  // ---- the devices (on paper), never over a word still on screen
  const wordsEnd = (t0: number, t1: number) => Math.max(t0, ...screens.filter(s => s.from < t1 && s.to > t0).map(s => s.to));
  let holesSet = 0;
  for (const d0 of dir.devices ?? []) {
    const d = { ...d0, at: wordsEnd(d0.at, d0.to) };
    if (f(d.to) - f(d.at) < 4) continue;
    const n = f(d.to) - f(d.at);
    const sc: Screen = { id: `device-${d0.at}`, from: d.at, to: d.to, doodle: d.doodle };
    if (d.doodle === 'ring') sc.box = Array.from({ length: n }, (_, i) => [0.5, 0.5, 0.06 + 0.9 * ((i + 1) / n), 0.035 + 0.5 * ((i + 1) / n)] as Box);
    if (d.doodle === 'crack') {
      sc.amount = Array.from({ length: n }, (_, i) => Math.min(1.85, 0.08 + 1.9 * ((i + 1) / n) ** 0.8));
      sc.at = [0.5, 0.48];
    }
    if (d.doodle === 'holes') {
      sc.pts = HOLES[holesSet++ % HOLES.length];
      sc.n = Array.from({ length: n }, (_, i) => Math.min(7, i + 1));
      sc.cracks = Array.from({ length: n }, (_, i) => Math.max(0, Math.min(1, (i - 6) / 4)));
    }
    if (d.doodle === 'scribble') {
      sc.mode = 'ball';
      sc.box = Array.from({ length: n }, (_, i) => {
        const s = 0.9 - 0.8 * (i / n);
        return [0.5, 0.5, s, s * 0.6] as Box;
      });
    }
    screens.push(sc);
    flip.push([f(sc.from), f(sc.to)]);
  }

  // ---- the direction's own screens, then every box placed inside the region
  for (const sc of screens) {
    const over = sc.id ? dir.screens?.[sc.id] : undefined;
    if (over) Object.assign(sc, over);
  }
  const mx = (EDGE * Math.min(region.width, region.height)) / Math.max(1, region.width);
  const my = (EDGE * Math.min(region.width, region.height)) / Math.max(1, region.height);
  const place = (b: Box): Box => {
    const w = Math.min(b[2] * (1 - 2 * mx), 1 - 2 * mx);
    const h = Math.min(b[3] * (1 - 2 * my), 1 - 2 * my);
    const cx = Math.max(mx + w / 2, Math.min(1 - mx - w / 2, mx + b[0] * (1 - 2 * mx)));
    const cy = Math.max(my + h / 2, Math.min(1 - my - h / 2, my + b[1] * (1 - 2 * my)));
    return [cx, cy, w, h];
  };
  const point = ([x, y]: [number, number]): [number, number] => [mx + Math.max(0, Math.min(1, x)) * (1 - 2 * mx), my + Math.max(0, Math.min(1, y)) * (1 - 2 * my)];
  for (const sc of [...screens, ...sideIcons]) {
    const b = sc.box ?? ([0.5, 0.5, 0.7, 0.4] as Box);
    sc.box = Array.isArray(b[0]) ? (b as Box[]).map(place) : place(b as Box);
    if (sc.pts) sc.pts = sc.pts.map(point);
    if (sc.at) sc.at = point(sc.at);
  }

  // ---- inverted by default: the stretches the direction gives, else every chorus (its first screen to its last)
  // and the hero words and spelled letters
  const base: [number, number][] = [];
  if (dir.black) for (const b of dir.black) base.push([f(b.from), f(b.to)]);
  else {
    const chorusLines = [...chorusSpans.keys()].sort((a, b) => a - b);
    let run: [number, number] | null = null;
    let lastLine = -2;
    for (const li of chorusLines) {
      const [a, b] = chorusSpans.get(li)!;
      if (run && li === lastLine + 1) run[1] = Math.max(run[1], b);
      else {
        if (run) base.push(run);
        run = [a, b];
      }
      lastLine = li;
    }
    if (run) base.push(run);
    flip.push(...derivedFlip);
  }

  // ---- one state a frame: the inverted stretches XOR the flips (overlapping flips don't cancel each other)
  const ground = new Uint8Array(N);
  for (const [a, b] of base) ground.fill(1, Math.max(0, a), Math.min(N, b));
  const fl = new Uint8Array(N);
  for (const [a, b] of flip) fl.fill(1, Math.max(0, a), Math.min(N, b));
  const inv = new Uint8Array(N);
  for (let i = 0; i < N; i++) inv[i] = ground[i] ^ fl[i];
  // no state shorter than MIN_STATE frames: a short run takes the state around it
  for (let pass = 0; pass < 3; pass++) {
    let i = 0;
    while (i < N) {
      let j = i;
      while (j < N && inv[j] === inv[i]) j++;
      if (j - i < MIN_STATE && i > 0) inv.fill(inv[i - 1], i, j);
      i = j;
    }
  }
  // the strobe, written over everything (after the ≤ 3 a second pass, which it is exempt from)
  if (dir.strobe?.loop.length) {
    const { from, to, loop } = dir.strobe;
    for (let i = Math.max(0, f(from)); i < Math.min(N, f(to)); i++) inv[i] = Math.max(0, Math.min(2, loop[(i - f(from)) % loop.length] | 0));
  }

  screens.sort((a, b) => a.from - b.from);
  return { screens, sideIcons, inv };
};

/** The state (0 paper, 1 inverted, 2 the strobe's third) at each song second, from the same build the scene draws:
 *  for the video to invert its picture with the words. */
export const rumbleState = (lines: LyricLine[], options: RumbleOptions | Record<string, unknown>, manifest: Manifest) => {
  const r = buildRumble(lines, manifest, { x: 0, y: 0, width: 1, height: 1 }, rumbleOptions(options));
  return (t: number) => stateAt(r, t);
};

/** The picture rumble wants: light in its paper state (0), dark in its ink states (1, 2). */
export const rumblePicture = (lines: LyricLine[], options: Partial<RumbleOptions> | Record<string, unknown>, manifest: Manifest) => {
  const state = rumbleState(lines, options, manifest);
  return (t: number): PictureWant => (state(t) === 0 ? 'light' : 'dark');
};

/** Each hero screen's start (strength 1), or the direction's impacts; each with the line sung then (or next). */
export const rumbleHits = (lines: LyricLine[], options: RumbleOptions, manifest: Manifest): Hit[] => {
  const o = rumbleOptions(options);
  const lineAt = (t: number) => [...lines].reverse().find(l => l.start <= t)?.id ?? lines[0]?.id ?? '';
  if (o.direction?.impacts) return [...o.direction.impacts].sort((a, b) => a - b).map(t => ({ t, strength: 1, lineId: lineAt(t) }));
  const r = buildRumble(lines, manifest, { x: 0, y: 0, width: 1, height: 1 }, o);
  return r.screens.filter(s => s.hero && s.line).map(s => ({ t: s.from, strength: 1, lineId: s.line! }));
};
