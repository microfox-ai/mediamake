// subtitle-line's plan: which caption shows where and when, worked out once from the lines. Pure, with no JSX, so it
// is tested in node with a stand-in measure; index.tsx only draws it for the current frame.
//
// A line is shown whole, or a few words at a time (`words`), as one or two small rows in one place of the region.
// Each caption cuts, fades or rises in, and is handed hard to the next one. The line's bold words (the hero marks of
// its htmlText) are the key words, coloured when `key.mode` is `hero`; with `sung` every word takes the colour as it
// is sung (its time, or an even share of the line when the line has none).
import type { LyricLine } from '../../kit/manifest.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { DEFAULTS, type Options } from './options.ts';

/** A piece of a row in one colour state: a word (with the space before it), whether it is a key word, and when it is sung. */
export type Seg = { text: string; hero: boolean; at: number };
/** One row (or, upright, one column) of a caption, placed in frame pixels. */
export type Row = { segs: Seg[]; text: string; x: number; y: number; w: number; h: number };
/** A caption as it is drawn: its rows and size, when it shows, how it fades and how far it lifts as it comes. */
export type Caption = { id: string; rows: Row[]; size: number; from: number; to: number; fadeIn: number; fadeOut: number; rise: number };
export type StylePlan = { captions: Caption[]; o: Options; vertical: boolean };

const PITCH = 1.22;
/** An upright column: its width as a share of the size, the step between columns, and the letters' step down. */
const COL_W = 1.15;
const COL_PITCH = 1.4;
const LETTER_STEP = 1.05;
/** Letters set upright in a column (CJK and full-width forms); any other letters lie on their side, as in a vertical line of Latin. */
const UPRIGHT = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+/gu;
/** Seconds a caption of `n` words stays whole once it has arrived, so it can be read. */
const readTime = (n: number) => 0.3 + 0.12 * n;
/** A short line (this many words or fewer) stays whole for at least this long when no next line forces it off. */
const SHORT_WORDS = 6;
const SHORT_DWELL = 1;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pick = (v: string, list: string[], d: string) => (list.includes(v) ? v : d);

/** The options as plan and the scene use them: wrong kinds give the defaults, a choice that is not one gives the default's, numbers stay in range. */
export const resolve = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  return {
    ...o,
    size: clamp(o.size, 4, 400),
    case: pick(o.case, ['as written', 'upper', 'lower'], DEFAULTS.case),
    position: pick(o.position, ['bottom', 'centre', 'top'], DEFAULTS.position),
    side: pick(o.side, ['left', 'centre', 'right'], DEFAULTS.side),
    margin: clamp(o.margin, 0, 0.4),
    rows: Math.max(1, Math.round(o.rows)),
    minRows: clamp(Math.round(o.minRows), 1, 2),
    words: Math.max(0, Math.round(o.words)),
    orientation: pick(o.orientation, ['horizontal', 'vertical'], DEFAULTS.orientation),
    solo: clamp(o.solo, 0.2, 4),
    hold: Math.max(0, o.hold),
    swap: { mode: pick(o.swap.mode, ['cut', 'fade', 'rise'], DEFAULTS.swap.mode), in: Math.max(0, o.swap.in), out: Math.max(0, o.swap.out) },
    key: { ...o.key, mode: pick(o.key.mode, ['hero', 'sung', 'second row', 'none'], DEFAULTS.key.mode) },
    edge: { ...o.edge, style: pick(o.edge.style, ['shadow', 'outline', 'both', 'none'], DEFAULTS.edge.style), width: clamp(o.edge.width, 0, 0.3) },
  };
};

/** The words' size in this region: `size` is for a region 960 wide and 1080 tall, and the type scales with the region. */
export const baseSizeOf = (region: Region, o: Options): number => Math.max(10, o.size * Math.min(region.width / 960, region.height / 1080));

/** The room kept free inside each edge of the region, where RegionClip fades: half the size, at most a quarter of the region. */
export const edgeOf = (region: Region, o: Options): number => Math.min(baseSizeOf(region, o) * 0.5, region.width / 4, region.height / 4);

const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Which of the line's `n` words are in bold in its htmlText (the hero marks). Empty when the line has no marks. */
const heroFlags = (line: LyricLine, words: string[]): boolean[] => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  if (typeof html !== 'string') return [];
  const tokens: { text: string; bold: boolean }[] = [];
  let bold = 0;
  let cur = { text: '', bold: false };
  const flush = () => {
    if (cur.text) tokens.push(cur);
    cur = { text: '', bold: false };
  };
  for (const part of html.split(/(<[^>]*>)/)) {
    if (part.startsWith('<')) {
      if (/^<(b|strong)\b/i.test(part)) bold++;
      else if (/^<\/(b|strong)\s*>/i.test(part)) bold = Math.max(0, bold - 1);
      else if (/^<br\b/i.test(part)) flush();
      continue;
    }
    const text = part.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ');
    for (const ch of text) {
      if (/\s/.test(ch)) flush();
      else {
        cur.text += ch;
        cur.bold ||= bold > 0;
      }
    }
  }
  flush();
  if (tokens.length === words.length) return tokens.map(t => t.bold);
  // the marked text does not split into the same words: match them in order by their letters
  const flags = words.map(() => false);
  let j = 0;
  words.forEach((w, i) => {
    for (let k = j; k < tokens.length; k++)
      if (bare(tokens[k].text) === bare(w)) {
        flags[i] = tokens[k].bold;
        j = k + 1;
        break;
      }
  });
  return flags;
};

type Word = { text: string; at: number; hero: boolean };

/** The line's words as shown (case applied) with when each is sung: its word times, or the line's time shared evenly. */
const wordsOf = (line: LyricLine, o: Options): Word[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const n = texts.length;
  const end = Math.max(line.start, line.end);
  const timed = line.words.length === n && line.words.every(w => Number.isFinite(w.start));
  const flags = o.key.mode === 'hero' ? heroFlags(line, texts) : [];
  let last = line.start;
  return texts.map((text, i) => {
    const raw = timed ? line.words[i].start : line.start + (i * (end - line.start)) / Math.max(1, n);
    last = Math.max(last, Math.min(raw, end));
    const shown = o.case === 'upper' ? text.toLocaleUpperCase() : o.case === 'lower' ? text.toLocaleLowerCase() : text;
    return { text: shown, at: last, hero: flags[i] ?? false };
  });
};

type Chunk = { words: Word[]; from: number };

/**
 * The line cut into captions of at most `o.words` words, evenly sized, each showing from its first word until the next
 * one's. A caption that would show less than its reading time (readTime of its words) joins the next one; the last
 * is judged by the room it has up to `room` (the next line's start or the song's end), and joins the one before when
 * even that is too little.
 */
const chunksOf = (words: Word[], from: number, to: number, room: number, o: Options): Chunk[] => {
  const n = words.length;
  const k = o.words > 0 ? Math.ceil(n / o.words) : 1;
  const chunks: Chunk[] = [];
  let at = 0;
  for (let i = 0; i < k; i++) {
    const size = Math.floor(n / k) + (i < n % k ? 1 : 0);
    const part = words.slice(at, at + size);
    chunks.push({ words: part, from: i === 0 ? from : part[0].at });
    at += size;
  }
  const span = (i: number) => (i + 1 < chunks.length ? chunks[i + 1].from : Math.max(to, room)) - chunks[i].from;
  const short = (i: number) => span(i) < readTime(chunks[i].words.length) - 1e-9;
  for (let i = 0; i < chunks.length && chunks.length > 1; ) {
    if (!short(i)) i++;
    else if (i + 1 < chunks.length) chunks.splice(i, 2, { words: [...chunks[i].words, ...chunks[i + 1].words], from: chunks[i].from });
    else {
      chunks.splice(i - 1, 2, { words: [...chunks[i - 1].words, ...chunks[i].words], from: chunks[i - 1].from });
      i = Math.max(0, i - 1);
    }
  }
  return chunks.filter(c => c.words.length);
};

/** Greedy rows of word indexes no longer than `max`. */
const wrapIdx = (lens: number[], space: number, max: number): number[][] => {
  const rows: number[][] = [];
  let used = 0;
  lens.forEach((len, i) => {
    const row = rows[rows.length - 1];
    if (row && used + space + len <= max) {
      row.push(i);
      used += space + len;
    } else {
      rows.push([i]);
      used = len;
    }
  });
  return rows;
};

/** The split of the words into two rows whose longer row is shortest. */
const bestSplit = (lens: number[], space: number): number[][] => {
  let best = 1;
  let bestMax = Infinity;
  for (let s = 1; s < lens.length; s++) {
    const a = lens.slice(0, s).reduce((x, y) => x + y, 0) + space * (s - 1);
    const b = lens.slice(s).reduce((x, y) => x + y, 0) + space * (lens.length - s - 1);
    if (Math.max(a, b) < bestMax) {
      bestMax = Math.max(a, b);
      best = s;
    }
  }
  return [lens.map((_, i) => i).slice(0, best), lens.map((_, i) => i).slice(best)];
};

/**
 * The captions: one a chunk of a line, its rows centred (or set to a side) at the place the options name inside the
 * region less its edge. Rows too wide or too many shrink the words together, first down to 0.6 of their size to keep
 * to `rows`, then as far as it takes to fit. A caption shows from its first word (a line's first from its start)
 * until the next caption's, a line's last until its words are sung, `hold` whole and the exit are over (and not before
 * its reading time, about a second for a short line), and never past the next line's start or the song's last frame. A caption handed straight to the next one cuts. A line with no text is left out; word times
 * are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const vertical = o.orientation === 'vertical';
  const base = baseSizeOf(region, o);
  const edge = edgeOf(region, o);
  const inner = { x: region.x + edge, y: region.y + edge, w: region.width - 2 * edge, h: region.height - 2 * edge };
  const mx = o.margin * inner.w;
  const my = o.margin * inner.h;
  const sideless = o.side === 'centre';
  const topless = o.position === 'centre';
  const availLen = vertical ? inner.h - (topless ? 0 : my) : inner.w - (sideless ? 0 : mx);
  const availThick = vertical ? inner.w - (sideless ? 0 : mx) : inner.h - (topless ? 0 : my);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = lines.filter(l => l.text.trim()).sort((a, b) => a.start - b.start);

  // a column's length: upright letters take a step each, the rest (lying on their side) their width, and 0.05 em between all
  const lenOf = (text: string, size: number) => {
    if (!vertical) return measure(text, size);
    let len = [...text].length * size * 0.05;
    let last = 0;
    for (const m of text.matchAll(UPRIGHT)) {
      len += measure(text.slice(last, m.index), size) + [...m[0]].length * size * (LETTER_STEP - 0.05);
      last = m.index + m[0].length;
    }
    return len + measure(text.slice(last), size);
  };
  const thick = (k: number, size: number) => (vertical ? (k - 1) * size * COL_PITCH + size * COL_W : (k - 1) * size * PITCH + size);

  const layout = (words: Word[], id: string, from: number, to: number): Caption => {
    const n = words.length;
    let size = base * (n === 1 ? o.solo : 1);
    const s0 = size;
    const rowsFor = (sz: number): number[][] => {
      const lens = words.map(w => lenOf(w.text, sz));
      const space = lenOf(' ', sz);
      let rows = wrapIdx(lens, space, availLen);
      if (rows.length < o.minRows && n >= o.minRows) rows = bestSplit(lens, space);
      else if (o.balance && rows.length === 2) rows = bestSplit(lens, space);
      return rows;
    };
    const text = (row: number[]) => row.map(i => words[i].text).join(' ');
    let rows = rowsFor(size);
    while (rows.length > o.rows && size > s0 * 0.6) {
      size *= 0.94;
      rows = rowsFor(size);
    }
    const widest = () => Math.max(...rows.map(r => lenOf(text(r), size)));
    while ((thick(rows.length, size) > availThick || widest() > availLen) && size > 4) {
      size *= 0.92;
      rows = rowsFor(size);
    }
    size *= Math.min(1, availLen / Math.max(widest(), 1e-6), availThick / thick(rows.length, size));
    const k = rows.length;
    const block = thick(k, size);
    const placed = rows.map((row, r): Row => {
      const segs = row.map((i, j): Seg => ({ text: (j ? ' ' : '') + words[i].text, hero: words[i].hero, at: words[i].at }));
      const len = lenOf(text(row), size);
      if (vertical) {
        const left = o.side === 'left' ? inner.x + mx : o.side === 'right' ? inner.x + inner.w - mx - block : inner.x + (inner.w - block) / 2;
        const y = o.position === 'top' ? inner.y + my : o.position === 'bottom' ? inner.y + inner.h - my - len : inner.y + (inner.h - len) / 2;
        return { segs, text: text(row), x: left + (k - 1 - r) * size * COL_PITCH, y, w: size * COL_W, h: len };
      }
      const top = o.position === 'top' ? inner.y + my : o.position === 'bottom' ? inner.y + inner.h - my - block : inner.y + (inner.h - block) / 2;
      const x = o.side === 'left' ? inner.x + mx : o.side === 'right' ? inner.x + inner.w - mx - len : inner.x + (inner.w - len) / 2;
      return { segs, text: text(row), x, y: top + r * size * PITCH, w: len, h: size };
    });
    return { id, rows: placed, size, from, to, fadeIn: 0, fadeOut: 0, rise: Math.min(size * 0.5, edge) };
  };

  const fadeIn = o.swap.mode === 'cut' ? 0 : o.swap.in;
  const fadeOut = o.swap.mode === 'cut' ? 0 : o.swap.out;
  const captions: Caption[] = [];
  shown.forEach((line, i) => {
    const next = shown[i + 1];
    const from = Math.max(0, line.start);
    // the last moment a caption of this line may show: the next line's arrival, or the song's last frame
    const cap = Math.min(next ? next.start : Infinity, songEnd);
    // the line's words are sung to its end; the caption then keeps `hold` whole before it leaves
    const sung = Math.max(line.end, line.start) + o.hold + fadeOut;
    const words = wordsOf(line, o);
    const chunks = chunksOf(words, from, Math.min(sung, cap), cap, o);
    const last = chunks[chunks.length - 1];
    // arrived, whole for its reading time (about a second for a short line), then the exit: never cut into by the fade
    const dwell = Math.max(readTime(last.words.length), words.length <= SHORT_WORDS ? SHORT_DWELL : 0);
    const to = Math.min(cap, Math.max(sung, last.from + fadeIn + dwell + fadeOut));
    if (to <= from) return;
    chunks.forEach((c, j) => {
      const end = j + 1 < chunks.length ? chunks[j + 1].from : to;
      if (end > c.from) captions.push(layout(c.words, `${line.id}.${j}`, c.from, end));
    });
  });

  // fades: a caption handed straight to the next cuts (a rise still lifts the new one in); the rest fade as asked
  const { mode } = o.swap;
  captions.forEach((c, i) => {
    const handedOn = i > 0 && captions[i - 1].to >= c.from - 1e-3;
    const room = c.to - c.from;
    if (mode !== 'cut' && !(handedOn && mode === 'fade')) c.fadeIn = Math.min(o.swap.in, room / 2);
    if (mode !== 'cut') c.fadeOut = Math.min(o.swap.out, room / 2);
    if (i > 0 && handedOn) captions[i - 1].fadeOut = 0;
    if (mode !== 'rise') c.rise = 0;
  });
  return { captions, o, vertical };
};

/** How much of a caption shows at song time t, 0 to 1. */
export const opacityAt = (c: Caption, t: number): number =>
  t < c.from || t >= c.to ? 0 : Math.min(c.fadeIn > 0 ? clamp((t - c.from) / c.fadeIn) : 1, c.fadeOut > 0 ? clamp((c.to - t) / c.fadeOut) : 1);

/** How far below its place a caption is at song time t, px: it lifts into place as it arrives. */
export const liftAt = (c: Caption, t: number): number => (c.rise > 0 && c.fadeIn > 0 ? c.rise * Math.pow(1 - clamp((t - c.from) / c.fadeIn), 3) : 0);

/** The captions that show at song time t, with how much each shows and how far it still has to lift. */
export const captionsAt = (p: StylePlan, t: number): { caption: Caption; opacity: number; lift: number }[] =>
  p.captions
    .map(caption => ({ caption, opacity: opacityAt(caption, t), lift: liftAt(caption, t) }))
    .filter(s => s.opacity > 0);

/** Whether a word is coloured as a key word at song time t (row `r` of its caption). */
export const isKey = (key: Options['key']['mode'], seg: Seg, r: number, t: number): boolean =>
  key === 'hero' ? seg.hero : key === 'sung' ? t >= seg.at : key === 'second row' ? r === 1 : false;

/**
 * What the style draws at song time t, in frame pixels: one box a row of a caption that shows, the upright box its text
 * is laid out in with its lift applied, before any shadow; [] when nothing shows. The conformance tests read this.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  captionsAt(p, t).flatMap(({ caption, lift }) => caption.rows.map(r => ({ x: r.x, y: r.y + lift, w: r.w, h: r.h, text: r.text })));
