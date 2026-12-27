/**
 * The layouts: each is a rule for cutting a transcript into shots and for where the words of a shot sit
 * and how big they are. A layout is plain on purpose (no effect, one face), so the page shows the layout
 * and nothing else; its `prompt` says the same rule in words, for an AI that builds the video.
 *
 * `plan` is pure: timed lines, a frame and a way to measure text in, shots out. A shot's words are
 * placed one by one (x is a word's left edge, y the top of its row, in frame pixels).
 */
import type { Line, Word } from './lines';

export type Frame = { width: number; height: number };

/** A text's width at a size, in pixels: the page's real one, or a stand-in in the tests. It grows in step with the size. */
export type Measure = (text: string, size: number) => number;

/** One word of a shot: where it sits, when it comes on (`show`) and when it is sung (`at`; until then it is dim). */
export type Placed = { text: string; x: number; y: number; size: number; show: number; at: number };

/** What is on screen from `from` until `to` (song seconds). Shots never overlap. */
export type Shot = { from: number; to: number; items: Placed[] };

export type LayoutUnit = 'One word' | 'A few words' | 'A line' | 'A block';

export type Layout = {
  id: string;
  name: string;
  /** One line a person reads on the card. */
  about: string;
  /** How much a shot holds: the tab's filter. */
  unit: LayoutUnit;
  tags: string[];
  /** Drawn in capitals (a fitted block reads as a poster only in capitals). */
  caps?: boolean;
  /** The rule in words, for the AI: how the transcript is cut into shots and how a shot is set. */
  prompt: string;
  plan: (lines: Line[], frame: Frame, measure: Measure) => Shot[];
};

/* ---------- Shots from groups of words ---------- */

/** A shot stays this long after its last word, unless the next shot comes first (seconds). */
const HOLD = 1.2;
/** The part of the frame left empty on every side. */
const MARGIN = 0.08;
/** The space between two words, as a part of the size. */
const SPACE = 0.28;

type Box = { x: number; y: number; size: number };

/** When a shot's words come on: each as it is sung, all at the shot's start, or all at the start but dim until sung. */
type Reveal = 'sung' | 'shot' | 'dim';

type Recipe = {
  /** A line's words → the shots it is cut into. */
  group: (words: Word[], frame: Frame, measure: Measure) => Word[][];
  /** A shot's words → a box each, in the same order. `n` is the shot's number in the song. */
  place: (words: Word[], frame: Frame, measure: Measure, n: number) => Box[];
  reveal?: Reveal;
};

/** A line's words; with no word times, its text spread evenly over the line. */
const timed = (line: Line): Word[] => {
  if (line.words.length) return line.words;
  const texts = line.text.trim().split(/\s+/).filter(Boolean);
  const each = (line.end - line.start) / (texts.length || 1);
  return texts.map((text, i) => ({ text, start: line.start + i * each, end: line.start + (i + 1) * each }));
};

const build =
  (recipe: Recipe) =>
  (lines: Line[], frame: Frame, measure: Measure): Shot[] => {
    const groups = lines
      .flatMap(line => {
        const words = timed(line);
        return words.length ? recipe.group(words, frame, measure).filter(group => group.length) : [];
      })
      .sort((a, b) => a[0].start - b[0].start);
    let before = -Infinity;
    return groups.map((words, n) => {
      const from = Math.max(words[0].start, before);
      const next = groups[n + 1]?.[0].start ?? Infinity;
      const to = Math.max(from + 0.05, Math.min(next, words[words.length - 1].end + HOLD));
      before = to;
      const boxes = recipe.place(words, frame, measure, n);
      const items = words.map((word, i): Placed => {
        const at = recipe.reveal === 'shot' ? from : Math.min(Math.max(word.start, from), to - 0.001);
        return { text: word.text, ...boxes[i], show: recipe.reveal === 'sung' || !recipe.reveal ? at : from, at };
      });
      return { from, to, items };
    });
  };

/** How a person adjusted a layout: `size` times as big (1 is the layout's own), lifted by `lift` of the frame's height (down when below 0). */
export type Tune = { size?: number; lift?: number };

/** A block may grow until it is this much of the frame, each way. */
const MOST_OF_FRAME = 0.98;

/**
 * The shots with each one's words made bigger or smaller together, about the middle of the block they
 * form, and moved up or down. A block never grows past the frame and never leaves it: where the layout
 * already fills the frame, a bigger size changes nothing.
 */
export const tuneShots = (shots: Shot[], frame: Frame, measure: Measure, tune: Tune): Shot[] => {
  const wanted = tune.size ?? 1;
  const lift = tune.lift ?? 0;
  if (wanted === 1 && lift === 0) return shots;
  return shots.map(shot => {
    if (!shot.items.length) return shot;
    const left = Math.min(...shot.items.map(item => item.x));
    const right = Math.max(...shot.items.map(item => item.x + measure(item.text, item.size)));
    const top = Math.min(...shot.items.map(item => item.y));
    const bottom = Math.max(...shot.items.map(item => item.y + item.size));
    const [width, height] = [Math.max(right - left, 1), Math.max(bottom - top, 1)];
    const most = Math.min((frame.width * MOST_OF_FRAME) / width, (frame.height * MOST_OF_FRAME) / height);
    const scale = wanted > 1 ? Math.max(1, Math.min(wanted, most)) : wanted;
    const from = { x: (left + right) / 2, y: (top + bottom) / 2 };
    const inside = (value: number, half: number, all: number) => (half * 2 >= all ? value : Math.min(Math.max(value, half), all - half));
    const to = { x: inside(from.x, (width * scale) / 2, frame.width), y: inside(from.y - lift * frame.height, (height * scale) / 2, frame.height) };
    return { ...shot, items: shot.items.map(item => ({ ...item, x: to.x + (item.x - from.x) * scale, y: to.y + (item.y - from.y) * scale, size: item.size * scale })) };
  });
};

/** The shot on screen at a time, or null between shots. */
export const shotAt = (shots: Shot[], t: number): Shot | null => shots.find(shot => t >= shot.from && t < shot.to) ?? null;

/* ---------- Rows ---------- */

const unit = (f: Frame) => Math.min(f.width, f.height);
const wide = (f: Frame) => f.width > f.height;

const rowWidth = (row: Word[], size: number, measure: Measure) =>
  row.reduce((sum, word) => sum + measure(word.text, size), 0) + SPACE * size * Math.max(0, row.length - 1);

/** The size at which the row is exactly `width` wide. */
const fit = (row: Word[], width: number, measure: Measure) => {
  const at100 = rowWidth(row, 100, measure);
  return at100 > 0 ? (100 * width) / at100 : 100;
};

/** The wanted size, or smaller when the row would be wider than `most`. */
const sizeFor = (row: Word[], wanted: number, most: number, measure: Measure) => Math.min(wanted, fit(row, most, measure));

/** Rows filled left to right: a word that would pass `most` starts the next row. */
const wrap = (words: Word[], most: number, size: number, measure: Measure): Word[][] => {
  const rows: Word[][] = [];
  for (const word of words) {
    const row = rows[rows.length - 1];
    if (row && rowWidth([...row, word], size, measure) <= most) row.push(word);
    else rows.push([word]);
  }
  return rows;
};

/** Rows of about `most` letters: a poster's short rows. */
const byLetters = (words: Word[], most: number): Word[][] => {
  const rows: Word[][] = [];
  let letters = 0;
  for (const word of words) {
    if (rows.length && letters + 1 + word.text.length <= most) {
      rows[rows.length - 1].push(word);
      letters += 1 + word.text.length;
    } else {
      rows.push([word]);
      letters = word.text.length;
    }
  }
  return rows;
};

/** The list in runs of `n`. */
const slices = <T>(list: T[], n: number): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

/** As few parts as hold at most `most` words each, as even as they go. */
const parts = (words: Word[], most: number): Word[][] => slices(words, Math.ceil(words.length / Math.ceil(words.length / most)));

/** The words in `rows` rows of about the same length in letters. */
const balance = (words: Word[], rows: number): Word[][] => {
  const count = Math.max(1, Math.min(rows, words.length));
  const total = words.reduce((sum, word) => sum + word.text.length + 1, 0);
  const out: Word[][] = Array.from({ length: count }, () => []);
  let done = 0;
  for (const word of words) {
    const middle = done + (word.text.length + 1) / 2;
    out[Math.min(count - 1, Math.floor((middle / total) * count))].push(word);
    done += word.text.length + 1;
  }
  return out.filter(row => row.length);
};

/** How many letters and digits a word has: marks don't count. */
const letters = (word: Word) => [...word.text.replace(/[^\p{L}\p{M}\p{N}]/gu, '')].length;

/**
 * A clause as a lead-in and its punch: the small words that lead in, then the words that land big.
 * The punch is the clause's end phrase (its last word with the short words that lead into it: "at the
 * door", three words at most). A long word in the middle of the clause is the strong one instead, and
 * takes the middle row to itself, with small rows above and below. A clause of one or two words is all
 * punch, and a lone one-letter word never stands as a row.
 */
export const punchRows = (words: Word[]): { words: Word[]; big: boolean }[] => {
  const n = words.length;
  if (n <= 2) return [{ words, big: true }];
  const strong = words.reduce((best, word, i) => (letters(word) > letters(words[best]) ? i : best), 0);
  if (strong > 0 && strong < n - 1 && letters(words[strong]) >= 7 && letters(words[strong]) >= letters(words[n - 1]) + 3)
    return [
      { words: words.slice(0, strong), big: false },
      { words: [words[strong]], big: true },
      { words: words.slice(strong + 1), big: false },
    ];
  let from = n - 1;
  while (from > 1 && n - from < 3 && letters(words[from - 1]) <= 3) from--;
  // "I / AM THE BLADE" reads as a stray mark: the lead-in takes the next word too
  if (from === 1 && letters(words[0]) <= 1 && n - from > 1) from++;
  return [
    { words: words.slice(0, from), big: false },
    { words: words.slice(from), big: true },
  ];
};

type Row = { words: Word[]; size: number; lead?: number };
type Where = { align: 'left' | 'center' | 'right'; x: number } & ({ top: number } | { bottom: number } | { middle: number });

/** How tall the rows are together: each row's pitch, without the last row's leading. */
const heightOf = (rows: Row[]) => rows.reduce((sum, row, i) => sum + row.size * (i === rows.length - 1 ? 1 : (row.lead ?? 1.15)), 0);

/** The rows made smaller together until they are at most `most` tall. */
const shrink = (rows: Row[], most: number): Row[] => {
  const tall = heightOf(rows);
  return tall > most ? rows.map(row => ({ ...row, size: (row.size * most) / tall })) : rows;
};

/** Rows one under another, each word a box, in word order. */
const stack = (rows: Row[], where: Where, measure: Measure): Box[] => {
  const tall = heightOf(rows);
  let y = 'top' in where ? where.top : 'bottom' in where ? where.bottom - tall : where.middle - tall / 2;
  return rows.flatMap(row => {
    const width = rowWidth(row.words, row.size, measure);
    let x = where.align === 'left' ? where.x : where.align === 'right' ? where.x - width : where.x - width / 2;
    const boxes = row.words.map(word => {
      const box = { x, y, size: row.size };
      x += measure(word.text, row.size) + SPACE * row.size;
      return box;
    });
    y += row.size * (row.lead ?? 1.15);
    return boxes;
  });
};

/** A repeatable number from a text, and repeatable numbers from 0 to 1 from it: the same words always land the same way. */
const hash = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
};
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/* ---------- The recipes ---------- */

/** Rows of running text near the bottom (or anywhere a caption sits), a few rows a shot. */
const caption = (o: { rows: number; size: number; width: number; bottom: number; reveal: Reveal; align?: 'left' | 'center'; lead?: number }): Recipe => {
  const most = (f: Frame) => f.width * (wide(f) ? o.width : Math.min(0.84, o.width * 1.6));
  return {
    reveal: o.reveal,
    group: (words, f, m) => slices(wrap(words, most(f), unit(f) * o.size, m), o.rows).map(rows => rows.flat()),
    place: (words, f, m) => {
      const rows = wrap(words, most(f), unit(f) * o.size, m);
      const size = Math.min(...rows.map(row => sizeFor(row, unit(f) * o.size, f.width * 0.84, m)));
      const where = o.align === 'left' ? { align: 'left' as const, x: f.width * MARGIN } : { align: 'center' as const, x: f.width / 2 };
      return stack(rows.map(row => ({ words: row, size, lead: o.lead ?? 1.25 })), { ...where, bottom: f.height * o.bottom }, m);
    },
  };
};

/** A few words a shot, a row each, centred. */
const wordRows = (most: number, size: number): Recipe => ({
  group: words => parts(words, most),
  place: (words, f, m) => {
    const each = Math.min(...words.map(word => sizeFor([word], unit(f) * size, f.width * 0.84, m)), (f.height * 0.84) / (words.length * 1.05));
    return stack(words.map(word => ({ words: [word], size: each, lead: 1.05 })), { align: 'center', x: f.width / 2, middle: f.height / 2 }, m);
  },
});

/** A line as a left or right column, the other side of the frame left free. */
const column = (side: (n: number) => 'left' | 'right'): Recipe => ({
  group: words => parts(words, 12),
  place: (words, f, m, n) => {
    const most = f.width * (wide(f) ? 0.4 : 0.84);
    const wanted = unit(f) * 0.095;
    const rows = wrap(words, most, wanted, m);
    const size = Math.min(wanted, ...rows.map(row => fit(row, most, m)));
    const set = shrink(rows.map(row => ({ words: row, size })), f.height * 0.84);
    const at = side(n);
    return stack(set, { align: at, x: at === 'left' ? f.width * MARGIN : f.width * (1 - MARGIN), middle: f.height / 2 }, m);
  },
});

const RECIPES = {
  captionTwo: caption({ rows: 2, size: 0.062, width: 0.5, bottom: 0.9, reveal: 'shot' }),
  captionOne: caption({ rows: 1, size: 0.058, width: 0.46, bottom: 0.9, reveal: 'shot' }),
  litLine: caption({ rows: 2, size: 0.078, width: 0.56, bottom: 0.84, reveal: 'dim' }),
  corner: caption({ rows: 3, size: 0.045, width: 0.3, bottom: 0.9, reveal: 'sung', align: 'left', lead: 1.3 }),

  oneWord: wordRows(1, 0.26),
  twoWords: wordRows(2, 0.2),

  fill: {
    group: words => words.map(word => [word]),
    place: (words, f, m) => {
      const size = Math.min(fit(words, f.width * 0.92, m), f.height * 0.8);
      return stack([{ words, size }], { align: 'center', x: f.width / 2, middle: f.height / 2 }, m);
    },
  } satisfies Recipe,

  boxFour: {
    group: words => slices(byLetters(words, 11), 4).map(rows => rows.flat()),
    place: (words, f, m) => {
      const box = f.width * (wide(f) ? 0.4 : 0.8);
      const rows = byLetters(words, 11).map(row => ({ words: row, size: Math.min(fit(row, box, m), f.height * 0.3), lead: 1 }));
      const set = shrink(rows, f.height * 0.84);
      // the box gets narrower with its rows, and stays in the middle
      const scale = set[0].size / rows[0].size;
      return stack(set, { align: 'left', x: (f.width - box * scale) / 2, middle: f.height / 2 }, m);
    },
  } satisfies Recipe,

  centreStack: {
    group: words => parts(words, 12),
    place: (words, f, m) => {
      const rows = balance(words, Math.min(4, Math.ceil(words.length / 3)));
      const size = Math.min(unit(f) * 0.115, ...rows.map(row => fit(row, f.width * 0.84, m)));
      return stack(shrink(rows.map(row => ({ words: row, size })), f.height * 0.84), { align: 'center', x: f.width / 2, middle: f.height / 2 }, m);
    },
  } satisfies Recipe,

  leftColumn: column(() => 'left'),
  sides: column(n => (n % 2 ? 'right' : 'left')),

  heroLockup: {
    group: words => parts(words, 10),
    place: (words, f, m) => {
      const box = f.width * (wide(f) ? 0.5 : 0.84);
      const small = unit(f) * 0.055;
      // the hero is the longest word; of two as long, the later one
      const hero = words.reduce((best, word, i) => (word.text.length >= words[best].text.length ? i : best), 0);
      const smallRows = (list: Word[]) => wrap(list, box, small, m).map(row => ({ words: row, size: sizeFor(row, small, box, m), lead: 1.3 }));
      const rows: Row[] = [
        ...smallRows(words.slice(0, hero)),
        { words: [words[hero]], size: Math.min(fit([words[hero]], box, m), f.height * 0.34), lead: 1.1 },
        ...smallRows(words.slice(hero + 1)),
      ];
      return stack(shrink(rows, f.height * 0.84), { align: 'center', x: f.width / 2, middle: f.height / 2 }, m);
    },
  } satisfies Recipe,

  leadInPunch: {
    group: words => parts(words, 8),
    place: (words, f, m) => {
      const most = f.width * (wide(f) ? 0.75 : 0.84);
      const [small, big] = [unit(f) * 0.055, unit(f) * 0.14];
      const rows = punchRows(words).map(row => ({ words: row.words, size: row.big ? big : small, lead: row.big ? 1.12 : 1.35 }));
      // a row too wide makes the whole shot smaller, so the two sizes keep their ratio
      const k = Math.min(1, ...rows.map(row => most / rowWidth(row.words, row.size, m)));
      const set = shrink(rows.map(row => ({ ...row, size: row.size * k })), f.height * 0.6);
      // the block stands on the bottom of the frame and grows upward
      return stack(set, { align: 'center', x: f.width / 2, bottom: f.height * 0.9 }, m);
    },
  } satisfies Recipe,

  lineBuild: {
    group: (words, f, m) => wrap(words, f.width * 0.86, unit(f) * 0.09, m),
    place: (words, f, m) =>
      stack([{ words, size: sizeFor(words, unit(f) * 0.09, f.width * 0.86, m) }], { align: 'center', x: f.width / 2, middle: f.height / 2 }, m),
  } satisfies Recipe,

  staircase: {
    group: words => parts(words, 5),
    place: (words, f, m) => {
      const area = f.width * 0.84;
      const pitch = 1.08;
      let size = Math.min(unit(f) * 0.15, (f.height * 0.84) / (words.length * pitch));
      const widest = Math.max(...words.map(word => m(word.text, size)));
      if (widest > area * 0.7) size *= (area * 0.7) / widest;
      const widths = words.map(word => m(word.text, size));
      // every step as far right as the size, unless a later word would leave the frame
      const step = words.length > 1 ? Math.max(0, Math.min(size * 1.4, ...widths.slice(1).map((width, i) => (area - width) / (i + 1)))) : 0;
      const reach = Math.max(...widths.map((width, i) => i * step + width));
      const left = (f.width - reach) / 2;
      const top = (f.height - (words.length - 1) * size * pitch - size) / 2;
      return words.map((_, i) => ({ x: left + i * step, y: top + i * size * pitch, size }));
    },
  } satisfies Recipe,

  scattered: {
    group: words => parts(words, 6),
    place: (words, f, m) => {
      const [cols, rows] = wide(f) ? [3, 2] : [2, 3];
      const cell = { width: (f.width * 0.84) / cols, height: (f.height * 0.84) / rows };
      const next = rng(hash(words.map(word => word.text).join(' ')));
      // the cells in a mixed order: a word a cell, so no two words meet
      const cells = Array.from({ length: cols * rows }, (_, i) => i);
      for (let i = cells.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [cells[i], cells[j]] = [cells[j], cells[i]];
      }
      return words.map((word, i) => {
        const c = cells[i];
        const size = Math.min(unit(f) * (0.07 + 0.07 * next()), cell.height * 0.8, fit([word], cell.width * 0.92, m));
        return {
          x: f.width * MARGIN + (c % cols) * cell.width + (cell.width - m(word.text, size)) * next(),
          y: f.height * MARGIN + Math.floor(c / cols) * cell.height + (cell.height - size) * next(),
          size,
        };
      });
    },
  } satisfies Recipe,

  wordStack: {
    group: words => parts(words, 5),
    place: (words, f, m) => {
      const most = f.width * (wide(f) ? 0.6 : 0.84);
      const size = Math.min(unit(f) * 0.17, (f.height * 0.84) / (words.length * 1.02), ...words.map(word => fit([word], most, m)));
      return stack(words.map(word => ({ words: [word], size, lead: 1.02 })), { align: 'left', x: f.width * (wide(f) ? 0.14 : MARGIN), middle: f.height / 2 }, m);
    },
  } satisfies Recipe,

  topAndBottom: {
    group: words => parts(words, 10),
    place: (words, f, m) => {
      const [top, bottom] = words.length > 1 ? balance(words, 2) : [[], words];
      const row = (list: Word[]) => ({ words: list, size: sizeFor(list, unit(f) * 0.085, f.width * 0.84, m) });
      return [
        ...(top.length ? stack([row(top)], { align: 'center', x: f.width / 2, top: f.height * 0.09 }, m) : []),
        ...stack([row(bottom)], { align: 'center', x: f.width / 2, bottom: f.height * 0.91 }, m),
      ];
    },
  } satisfies Recipe,
};

/* ---------- The layouts ---------- */

/** A layout's rule in words: five parts every layout has, and the parts only some need (how a shot is split into rows, what is never shown, what was measured). */
const say = (o: { shots: string; rows?: string; arrangement: string; size: string; timing: string; never?: string; fits: string; measured?: string }) =>
  [
    `Shots: ${o.shots}`,
    o.rows && `Rows of a shot: ${o.rows}`,
    `Arrangement: ${o.arrangement}`,
    `Size: ${o.size}`,
    `Timing: ${o.timing}`,
    o.never && `Never: ${o.never}`,
    `Fits: ${o.fits}`,
    o.measured && `Measured on the video it comes from (a 1920 × 1080 frame): ${o.measured}`,
  ]
    .filter(Boolean)
    .join('\n');

export const LAYOUTS: Layout[] = [
  {
    id: 'two-lines-bottom',
    name: 'Two lines at the bottom',
    about: 'A caption: up to two rows of running text, centred near the bottom edge. The picture keeps the frame.',
    unit: 'A line',
    tags: ['caption', 'subtitle', 'bottom', 'two rows', 'small', 'readable'],
    prompt: say({
      shots: 'Cut the transcript at its own lines. A line that does not fit in two rows becomes two or more shots, each at most two rows, cut where a row ends (never inside a phrase when a pause is near).',
      arrangement: 'One block, centred left to right, its last row sitting about a tenth of the frame above the bottom edge. Rows break where the text reaches about half the frame width; the second row is never a single orphan word if the break can move.',
      size: 'Small and even: about 6% of the frame height, every word the same size, with a little more than normal line spacing. No word is bigger than another.',
      timing: 'The whole shot is on from its first word and is replaced, in place, by the next shot. With a gap in the singing, it leaves a little after its last word.',
      fits: 'Verses, fast lyrics and any video where the picture or the subject must stay clear. The quietest layout on the shelf.',
    }),
    plan: build(RECIPES.captionTwo),
  },
  {
    id: 'one-line-bottom',
    name: 'One line at the bottom',
    about: 'A single short row at the bottom, like a subtitle. Long lines are cut into several rows that follow each other.',
    unit: 'A few words',
    tags: ['subtitle', 'caption', 'bottom', 'one row', 'small'],
    prompt: say({
      shots: 'Cut every line into rows short enough to read at a glance (about four to six words, at most half the frame wide). Each row is its own shot.',
      arrangement: 'One row only, centred left to right, about a tenth of the frame above the bottom edge. Never two rows on screen.',
      size: 'Small: about 6% of the frame height, one size for every word.',
      timing: 'A row comes on with its first word and is swapped for the next row in the same place. The swaps follow the phrasing, so a shot lasts about one to two seconds.',
      fits: 'Talking-head videos, story songs, and any picture that should not be covered.',
    }),
    plan: build(RECIPES.captionOne),
  },
  {
    id: 'lead-in-punch',
    name: 'Lead-in and punch',
    about: 'A shot a sung clause at the bottom of the frame: a small row leads in, then the words that matter land big under it.',
    unit: 'A few words',
    caps: true,
    tags: ['two rows', 'big and small', 'punch', 'bottom', 'rap', 'clause', 'size contrast', 'three rows', 'impact', 'lower third'],
    prompt: say({
      shots:
        'Cut the transcript by how it is SUNG, never by its written lines: one shot a sung clause. Find the tempo and count in bars. In a verse a clause usually fills a bar (the stress on beat 1, the rhyme on beat 3): one shot. A clause with two parallel halves or a sung pause in it ("if you run, / I\'ll bring you home") is two shots of about half a bar each. In a chorus two phrases are sung a bar: one shot a half-line, each ending on its stressed word. A chant or a shouted word is a shot of its own. A shot holds two to eight words (a lead-in of up to five, a punch of up to three); a clause with more is cut at its natural break. Check every cut against the word timings: a shot starts on its first sung word and its last word is the one the voice leans on.',
      rows:
        'Split every shot into a lead-in and a punch. The punch is the end phrase of the clause, the one to three words the voice lands on ("at the door", "start to burn", "the storm"): it is the LAST row and every word of it is big. Everything sung before it is the lead-in: one small row above. So a shot is two rows: small, then big. When the strong word sits in the middle of the clause ("we gave them EVERYTHING we had", "it takes a THOUSAND little steps"), use three rows: small lead-in, the strong word alone and big, then the rest small under it. A shot that is only a punch (a chant, "Light it") is one big row. Never mix big and small words in one row.',
      arrangement:
        'All capitals. Every row is centred on the frame\'s middle. The block stands near the bottom: the last row\'s baseline at about 86% of the frame height, and rows stack UPWARD from it, so a taller shot grows up, away from the bottom edge, and the picture\'s subject above stays clear. The gap between a small row and the big row under it is half the small size (from the small row\'s baseline to the top of the big capitals). Two big words in a row stand about a third of the big size apart; small words a normal word space apart. The big words are tracked a little wide (about 0.07 em); the small ones are not.',
      size: 'Two sizes only, and the difference is the look: small about 5.5% of the frame height, big about 14%, so the punch is two and a half times the lead-in. No row is wider than 75% of the frame; when one would be, the WHOLE shot is scaled down together, so the ratio between the two sizes never changes. Never shrink one row alone and never wrap the punch onto a second row: cut the shot shorter instead.',
      timing:
        'The whole shot is laid out before anything shows, so no word ever moves or re-centres. Each word appears in its own place as it is sung, the lead-in first, then the punch on its beat; let a word come about 0.4 s before it is sung where there is room. Shots hand over with a cut, never an overlap and never a wait: a shot goes 0.05 s after its last word has been sung, so the punch is on screen while it is sung, and the next shot\'s first words come in from then (when several are due at once, one after another 0.07 s apart, in reading order). Before a gap in the singing a shot holds for a second, then clears. Before a big hit in the music (a drop, a stop) the screen is clear.',
      never:
        'a lone one-letter word as a row ("I / BREAK THE SILENCE" becomes "I break / THE SILENCE"); a comma or a full stop on screen (a stop beside a big word reads as a stray dot; an exclamation mark that is sung stays); a small word left alone on the last row; two shots on screen at once.',
      fits: 'Rap, shouted verses and heavy choruses over a picture whose subject is in the upper two thirds. It wants a hard entrance on the big words (Strike Impact was made with it) and two faces: a heavy display face for the punch and a quieter, leaning one for the lead-in.',
      measured: 'small 54 to 64 px, big 145 to 150 px, baseline at 930 to 935 px, rows at most 1440 px wide; 79 shots over a 3-minute song at 90 bpm, most of them 1.3 s (a half-line) or 2.7 s (a clause a bar) long.',
    }),
    plan: build(RECIPES.leadInPunch),
  },
  {
    id: 'whole-line-lit',
    name: 'Whole line, lit word by word',
    about: 'The line stands in the lower third from the start, dim, and each word lights up as it is sung.',
    unit: 'A line',
    tags: ['karaoke', 'sing along', 'lower third', 'two rows', 'follow the word'],
    prompt: say({
      shots: 'One shot a line. A line longer than two rows is cut into shots of two rows.',
      arrangement: 'Up to two centred rows in the lower third of the frame. Every word of the shot is in its final place from the first frame: nothing moves or reflows while it is sung.',
      size: 'Medium: about 8% of the frame height, all words one size.',
      timing: 'The whole shot appears dim (about 40% opacity) just as its first word starts. Each word goes to full strength exactly when it is sung and stays lit. The next line replaces it.',
      fits: 'Chants, sing-along choruses and devotional songs, where the viewer follows the words. It pairs naturally with a glow or a colour change as the "lit" state.',
    }),
    plan: build(RECIPES.litLine),
  },
  {
    id: 'four-lines-box',
    name: 'Four lines in a box',
    about: 'A tall block of up to four rows, every row stretched to the same width, so short rows are huge and long rows small.',
    unit: 'A block',
    tags: ['box', 'poster', 'justified', 'width fitting', 'stacked rows', 'block', 'four rows'],
    caps: true,
    prompt: say({
      shots: 'Break each line into short rows of one to three words (about ten letters a row). A shot is up to four of these rows; a longer line continues in the next shot.',
      arrangement: 'An upright box in the middle of the frame, about 40% of the frame wide (80% on a tall frame). Rows are stacked tight with almost no space between them, all starting at the box\'s left edge and all ending at its right edge. In capitals.',
      size: 'Every row is scaled until it is exactly as wide as the box. So a one-word row is very large and a three-word row is small: the size contrast comes from the words themselves. If the block would be taller than the frame, the whole block shrinks together.',
      timing: 'The rows build from the top, each word appearing as it is sung, until the block is complete; it holds, then the next block replaces it.',
      fits: 'Hooks, choruses and slogans. It reads as a poster, so it wants a heavy condensed face.',
    }),
    plan: build(RECIPES.boxFour),
  },
  {
    id: 'one-word',
    name: 'One word at a time',
    about: 'Each word alone in the middle of the frame, replaced by the next. Fast and hard to miss.',
    unit: 'One word',
    tags: ['single word', 'fast', 'centred', 'flash', 'rapid'],
    prompt: say({
      shots: 'Every word is its own shot. Nothing is grouped: a ten-word line is ten shots.',
      arrangement: 'The word sits in the exact middle of the frame, alone. Nothing else is on screen.',
      size: 'Large: about a quarter of the frame height. A long word is made smaller until it fits within the side margins; short words are not enlarged beyond the standard size.',
      timing: 'A word appears the moment it is sung and is cut away when the next word starts. After the last word of a phrase it holds for about a second, then the frame is empty until the next word.',
      fits: 'Rap, fast verses and drops. The eye never moves, so very fast lyrics stay readable.',
    }),
    plan: build(RECIPES.oneWord),
  },
  {
    id: 'two-words',
    name: 'Two words at a time',
    about: 'The words go by in pairs: two rows in the middle, the second landing under the first.',
    unit: 'A few words',
    tags: ['double words', 'pairs', 'two rows', 'centred', 'fast'],
    prompt: say({
      shots: 'Cut each line into pairs of words. A line with an odd number of words ends on a single word.',
      arrangement: 'Two rows in the middle of the frame, one word a row, centred on each other.',
      size: 'Large: about a fifth of the frame height, both words the same size (the longer of the two decides, so neither leaves the margins).',
      timing: 'The first word appears as it is sung; the second lands under it on its own beat. The pair is cut away when the next pair starts.',
      fits: 'Mid-tempo verses and punchy hooks: faster than whole lines, calmer than single words.',
    }),
    plan: build(RECIPES.twoWords),
  },
  {
    id: 'one-word-fills',
    name: 'One word filling the frame',
    about: 'Each word blown up until it runs from edge to edge. Short words become enormous.',
    unit: 'One word',
    tags: ['giant', 'full frame', 'edge to edge', 'single word', 'impact'],
    caps: true,
    prompt: say({
      shots: 'Every word is its own shot.',
      arrangement: 'The word is centred and takes the whole frame; there is no room for anything else. In capitals.',
      size: 'Each word is scaled until it is about 92% of the frame wide, whatever its length, up to 80% of the frame height. So "GO" is gigantic and "EVERYTHING" is a wide band.',
      timing: 'A word slams on as it is sung and is replaced by the next. The size jump from word to word is the effect; no other motion is needed.',
      fits: 'Drops, chants, shouted hooks and titles. Too heavy for a whole verse.',
    }),
    plan: build(RECIPES.fill),
  },
  {
    id: 'centre-stack',
    name: 'Centred stack',
    about: 'The whole line in the middle of the frame, broken into two to four even rows.',
    unit: 'A line',
    tags: ['centred', 'stacked rows', 'balanced', 'whole line', 'classic'],
    prompt: say({
      shots: 'One shot a line. Only a very long line (more than twelve words) is split, into two even halves.',
      arrangement: 'Rows of about three words, broken so every row is nearly the same length (no long row over a one-word row), centred on each other and centred in the frame both ways.',
      size: 'Medium to large: about 11% of the frame height, one size for the whole line. A long line gets smaller so the widest row stays inside the margins.',
      timing: 'Words appear one by one as they are sung, each in its final place, so the stack fills in reading order. The finished line holds until the next line replaces it.',
      fits: 'Most songs: the default lyric-video layout. It carries any word effect without fighting it.',
    }),
    plan: build(RECIPES.centreStack),
  },
  {
    id: 'left-column',
    name: 'Left column',
    about: 'The line set as a left-aligned column on the left side, leaving the right side of the frame free.',
    unit: 'A line',
    tags: ['left aligned', 'column', 'side', 'subject on the right', 'editorial'],
    prompt: say({
      shots: 'One shot a line (a line over twelve words is split in two).',
      arrangement: 'A left-aligned column whose left edge is the left margin. Rows break at about 40% of the frame width, so the right 55% of the frame is never touched. The column is centred top to bottom.',
      size: 'Medium: about 9.5% of the frame height, one size. A column too tall for the frame shrinks as a whole.',
      timing: 'Words appear as they are sung, in place, filling the column from its top row down. The next line replaces it.',
      fits: 'Artwork or footage with the subject on the right. Mirror it for a subject on the left.',
    }),
    plan: build(RECIPES.leftColumn),
  },
  {
    id: 'alternating-sides',
    name: 'Alternating sides',
    about: 'Each line is a column on one side of the frame; the next line takes the other side.',
    unit: 'A line',
    tags: ['left and right', 'columns', 'alternate', 'ping pong', 'two sides'],
    prompt: say({
      shots: 'One shot a line (a line over twelve words is split in two).',
      arrangement: 'Odd shots are a left-aligned column at the left margin; even shots are a right-aligned column at the right margin. Rows break at about 40% of the frame width, so the two columns never share space and the middle of the frame stays free.',
      size: 'Medium: about 9.5% of the frame height, one size.',
      timing: 'Words appear as they are sung. When the next line starts on the other side, the old column leaves at once, so the eye is thrown across the frame on every line.',
      fits: 'Call-and-answer lyrics, duets, and a centred subject with space on both sides.',
    }),
    plan: build(RECIPES.sides),
  },
  {
    id: 'hero-word-lockup',
    name: 'Hero word lockup',
    about: 'One word of the line is set huge; the words before and after it are small rows above and below.',
    unit: 'A line',
    tags: ['hero word', 'big and small', 'lockup', 'emphasis', 'size contrast'],
    prompt: say({
      shots: 'One shot a line (a line over ten words is split in two, each with its own hero).',
      arrangement: 'A centred block about half the frame wide. The hero word has a row to itself. The words sung before it sit in small rows above it, the words after it in small rows below, all centred. If no hero word is marked, take the word that carries the meaning (a noun or verb, never "the" or "and"); the longest word is a fair stand-in.',
      size: 'Two sizes only. The hero is scaled to the full width of the block (up to a third of the frame height). The small rows are about 5.5% of the frame height, roughly a fifth of the hero.',
      timing: 'Words appear as they are sung, so the small row above builds first, the hero lands on its own beat, and the row below finishes the thought.',
      fits: 'Choruses and title lines. It needs a hero face and a quiet face (see the font mixes).',
    }),
    plan: build(RECIPES.heroLockup),
  },
  {
    id: 'line-builds',
    name: 'A line that builds',
    about: 'One row across the middle that grows word by word, then is replaced by the next row.',
    unit: 'A few words',
    tags: ['one row', 'build', 'word by word', 'centred', 'accumulate'],
    prompt: say({
      shots: 'Cut each line into rows that fit across the frame (most lines are one row; a long line is two or three). Each row is a shot.',
      arrangement: 'A single row centred in the middle of the frame. Every word has its final place from the start: the row does not re-centre as it grows.',
      size: 'Medium: about 9% of the frame height. A row that would be wider than the margins gets smaller.',
      timing: 'The row starts empty. Each word appears in its place as it is sung, left to right, until the row is whole; it holds a moment and the next row replaces it.',
      fits: 'Slow and mid-tempo lines where each word should register, and any effect that draws one word at a time.',
    }),
    plan: build(RECIPES.lineBuild),
  },
  {
    id: 'staircase',
    name: 'Staircase',
    about: 'Each word steps down and to the right of the last one, like stairs across the frame.',
    unit: 'A few words',
    tags: ['diagonal', 'steps', 'stairs', 'cascade', 'one word a row'],
    prompt: say({
      shots: 'Cut each line into groups of at most five words, as even as they go.',
      arrangement: 'One word a row. Each row starts further right than the row above by the same step, so the words run diagonally from the upper left to the lower right. The whole staircase is centred in the frame.',
      size: 'Large: up to 15% of the frame height, one size for the group, smaller when five rows must fit the height.',
      timing: 'Words appear as they are sung, each one step lower, so the eye walks down the stairs. The group holds, then the next group starts again from the top.',
      fits: 'Build-ups, lists and lines that gather speed.',
    }),
    plan: build(RECIPES.staircase),
  },
  {
    id: 'scattered',
    name: 'Scattered',
    about: 'The words of a line land all over the frame, each at its own size, never touching.',
    unit: 'A few words',
    tags: ['scattered', 'random', 'collage', 'all over', 'mixed sizes'],
    prompt: say({
      shots: 'Cut each line into groups of at most six words.',
      arrangement: 'Divide the frame into six areas (three across, two down; on a tall frame two across, three down). Each word takes one area, in a mixed order, and sits at an uneven spot inside it, so the words look thrown but never overlap or leave the frame. Use the same placement every time the same words come (repeatable, not random on each render).',
      size: 'Mixed: each word between about 7% and 14% of the frame height, at random, and small enough to stay in its area.',
      timing: 'Words appear as they are sung, each somewhere new, and all stay until the group is complete. Then the frame clears for the next group.',
      fits: 'Chaotic or playful sections, ad-libs and bridges. Hard to read at high speed.',
    }),
    plan: build(RECIPES.scattered),
  },
  {
    id: 'word-stack',
    name: 'One word a row',
    about: 'A tall left-aligned list: every word on its own row, as big as the height allows.',
    unit: 'A few words',
    tags: ['vertical', 'list', 'left aligned', 'tower', 'one word a row'],
    caps: true,
    prompt: say({
      shots: 'Cut each line into groups of at most five words.',
      arrangement: 'One word a row, all rows starting at the same left edge (a little in from the left margin), stacked tight into a tower that is centred top to bottom. In capitals.',
      size: 'Large: the rows share the frame height, so three words are very big and five are smaller (at most 17% of the frame height each). All rows are one size.',
      timing: 'Words appear as they are sung, top to bottom. The tower holds, then the next group replaces it.',
      fits: 'Short punchy lines and tall (9:16) frames.',
    }),
    plan: build(RECIPES.wordStack),
  },
  {
    id: 'top-and-bottom',
    name: 'Top and bottom',
    about: 'The line is split in two: the first half along the top edge, the second along the bottom. The middle stays free.',
    unit: 'A line',
    tags: ['split', 'top', 'bottom', 'frame the subject', 'two rows'],
    prompt: say({
      shots: 'One shot a line (a line over ten words is split in two).',
      arrangement: 'Split the line into two halves of about the same length, at the phrase break if there is one. The first half is one centred row near the top edge; the second half is one centred row near the bottom edge. Nothing is ever set in the middle 70% of the frame.',
      size: 'Medium: about 8.5% of the frame height, a row smaller if it would pass the margins.',
      timing: 'The top row builds as it is sung, then the bottom row: the eye drops across the picture once a line.',
      fits: 'A strong centred subject, portrait artwork, and lines with a natural two-part shape (question and answer).',
    }),
    plan: build(RECIPES.topAndBottom),
  },
  {
    id: 'corner-block',
    name: 'Corner block',
    about: 'A small left-aligned block of up to three rows tucked into the lower-left corner.',
    unit: 'A line',
    tags: ['corner', 'small', 'lower left', 'editorial', 'credits'],
    prompt: say({
      shots: 'Break each line into short rows (about 30% of the frame wide). A shot is up to three rows; a longer line continues in the next shot.',
      arrangement: 'A left-aligned block whose left edge is the left margin and whose last row sits a tenth of the frame above the bottom edge. It grows upward from that row. The rest of the frame is free.',
      size: 'Small: about 4.5% of the frame height, generous line spacing.',
      timing: 'Words appear as they are sung, in place. The block is replaced when the next one starts.',
      fits: 'Cinematic and editorial videos where the type is a quiet label over a strong picture.',
    }),
    plan: build(RECIPES.corner),
  },
];

/** One layout by its id. */
export const layoutOf = (id: string): Layout | undefined => LAYOUTS.find(layout => layout.id === id);
