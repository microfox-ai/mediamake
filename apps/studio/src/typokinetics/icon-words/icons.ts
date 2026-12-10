// icon-words' icons: plain line doodles of everyday things, each a few pen strokes in a box 100 high, the words each
// one stands for, and how a sung word is matched to one. Pure, with no JSX: plan.ts places the icons, index.tsx draws
// their paths.

export type Pt = [number, number];
/** One pen stroke in its icon's box (x from 0 to 100 × aspect, y from 0 to 100, down): a curve through its points, or straight runs. */
export type Stroke = { pts: Pt[]; smooth: boolean };
/** How an icon moves while it sits: all slow and small, none changes the ink's area by 5 % or its brightness. */
export type Motion = 'flicker' | 'pulse' | 'twinkle' | 'sway' | 'bob';
export type Icon = { aspect: number; motion: Motion; strokes: Stroke[] };

const s = (...pts: Pt[]): Stroke => ({ pts, smooth: true });
const l = (...pts: Pt[]): Stroke => ({ pts, smooth: false });
/** Points along an ellipse from angle a0 to a1 (degrees, 0 to the right, 90 down), as a smooth stroke. */
const arc = (cx: number, cy: number, rx: number, ry: number, a0 = 0, a1 = 360, n = 0): Stroke => {
  const steps = n || Math.max(6, Math.round(Math.abs(a1 - a0) / 20));
  return s(...Array.from({ length: steps + 1 }, (_, i): Pt => {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  }));
};
const mirror = (w: number, st: Stroke): Stroke => ({ ...st, pts: st.pts.map(([x, y]): Pt => [w - x, y]) });

const handle: Stroke = s([24, 18], [8, 20], [10, 36], [26, 42]);
const heartLeft: Stroke = s([50, 30], [42, 16], [26, 13], [12, 24], [10, 42], [22, 60], [38, 74], [50, 88]);

/** The icons. Each is a generic object anyone would draw. */
export const ICONS = {
  flame: {
    aspect: 0.8,
    motion: 'flicker',
    strokes: [
      s([40, 96], [20, 90], [12, 72], [18, 56], [27, 44], [28, 32], [36, 40], [38, 50], [44, 36], [44, 20], [40, 6], [54, 18], [66, 36], [70, 58], [66, 80], [56, 92], [40, 96]),
      s([40, 92], [31, 86], [30, 76], [36, 68], [40, 58], [46, 66], [50, 76], [48, 86], [40, 92]),
    ],
  },
  heart: { aspect: 1, motion: 'pulse', strokes: [heartLeft, mirror(100, heartLeft)] },
  star: { aspect: 1, motion: 'twinkle', strokes: [l([50, 6], [62, 37], [95, 38], [69, 58], [78, 91], [50, 72], [22, 91], [31, 58], [5, 38], [38, 37], [50, 6])] },
  sun: {
    aspect: 1,
    motion: 'twinkle',
    strokes: [
      arc(50, 50, 20, 20),
      ...Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return l([50 + 30 * Math.cos(a), 50 + 30 * Math.sin(a)], [50 + 43 * Math.cos(a), 50 + 43 * Math.sin(a)]);
      }),
    ],
  },
  moon: { aspect: 0.9, motion: 'sway', strokes: [arc(50, 50, 40, 40, 40, 320), arc(70, 50, 27.8, 27.8, 292.4, 67.6)] },
  cloud: {
    aspect: 1.3,
    motion: 'bob',
    strokes: [s([22, 78], [10, 68], [12, 54], [28, 50], [32, 34], [50, 24], [68, 30], [76, 42], [92, 36], [106, 44], [110, 58], [122, 66], [114, 78]), l([114, 78], [22, 78])],
  },
  rain: {
    aspect: 1.1,
    motion: 'bob',
    strokes: [
      s([20, 52], [10, 44], [16, 32], [30, 32], [36, 18], [54, 12], [70, 20], [74, 28], [88, 26], [98, 36], [92, 52]),
      l([92, 52], [20, 52]),
      l([32, 64], [26, 80]),
      l([54, 64], [48, 86]),
      l([76, 64], [70, 80]),
    ],
  },
  bolt: { aspect: 0.65, motion: 'sway', strokes: [l([42, 4], [12, 54], [34, 54], [22, 96], [56, 40], [34, 40], [42, 4])] },
  eye: {
    aspect: 1.5,
    motion: 'sway',
    strokes: [s([8, 50], [40, 22], [75, 14], [110, 22], [142, 50]), s([8, 50], [40, 76], [75, 84], [110, 76], [142, 50]), arc(75, 50, 18, 18), arc(75, 50, 6, 6)],
  },
  crown: { aspect: 1.2, motion: 'sway', strokes: [l([10, 80], [6, 30], [34, 56], [60, 14], [86, 56], [114, 30], [110, 80], [10, 80]), l([12, 92], [108, 92])] },
  arrow: {
    aspect: 1.8,
    motion: 'bob',
    strokes: [l([12, 50], [168, 50]), l([144, 30], [170, 50], [144, 70]), l([8, 32], [26, 50], [8, 68]), l([26, 32], [44, 50], [26, 68])],
  },
  bow: { aspect: 0.7, motion: 'sway', strokes: [s([20, 6], [46, 26], [56, 50], [46, 74], [20, 94]), l([20, 6], [20, 94])] },
  sword: { aspect: 1, motion: 'sway', strokes: [l([22, 70], [78, 14], [92, 8], [86, 22], [30, 78], [22, 70]), l([12, 60], [40, 88]), l([24, 76], [8, 92])] },
  glasses: {
    aspect: 1.8,
    motion: 'bob',
    strokes: [arc(46, 56, 30, 24), arc(134, 56, 30, 24), s([76, 50], [90, 42], [104, 50]), l([16, 48], [4, 34]), l([164, 48], [176, 34])],
  },
  chain: { aspect: 1.8, motion: 'sway', strokes: [arc(40, 50, 30, 18), arc(90, 50, 30, 18), arc(140, 50, 30, 18)] },
  cross: { aspect: 0.7, motion: 'sway', strokes: [l([35, 6], [35, 96]), l([8, 32], [62, 32])] },
  wave: {
    aspect: 1.5,
    motion: 'bob',
    strokes: [s([6, 40], [30, 24], [54, 40], [78, 56], [102, 40], [126, 24], [146, 40]), s([6, 68], [30, 52], [54, 68], [78, 84], [102, 68], [126, 52], [146, 68])],
  },
  clock: { aspect: 1, motion: 'sway', strokes: [arc(50, 50, 42, 42), l([50, 50], [50, 22]), l([50, 50], [70, 62])] },
  key: { aspect: 1.6, motion: 'sway', strokes: [arc(34, 50, 22, 22), l([56, 50], [152, 50]), l([132, 50], [132, 70]), l([148, 50], [148, 66])] },
  door: { aspect: 0.7, motion: 'sway', strokes: [l([10, 96], [10, 6], [60, 6], [60, 96]), arc(48, 54, 4, 4), l([2, 96], [68, 96])] },
  road: {
    aspect: 1,
    motion: 'bob',
    strokes: [l([10, 96], [42, 8]), l([90, 96], [58, 8]), l([50, 88], [50, 74]), l([50, 60], [50, 48]), l([50, 36], [50, 26])],
  },
  hand: {
    aspect: 0.85,
    motion: 'sway',
    strokes: [
      s([22, 96], [14, 66], [6, 48], [10, 40], [20, 46], [26, 58], [26, 20], [32, 14], [38, 20], [40, 48], [42, 10], [48, 6], [54, 12], [54, 46], [58, 14], [64, 10], [70, 16], [68, 50], [72, 28], [78, 26], [82, 32], [78, 66], [64, 96]),
    ],
  },
  bird: { aspect: 1.4, motion: 'bob', strokes: [s([8, 52], [34, 30], [60, 44], [70, 58]), s([70, 58], [82, 44], [108, 28], [132, 40])] },
  tear: {
    aspect: 0.7,
    motion: 'bob',
    strokes: [s([35, 6], [50, 36], [62, 60], [58, 82], [35, 94], [12, 82], [8, 60], [20, 36], [35, 6]), s([20, 64], [20, 72], [26, 80])],
  },
  bone: {
    aspect: 1.8,
    motion: 'sway',
    strokes: [l([40, 40], [140, 40]), l([40, 60], [140, 60]), arc(28, 36, 14, 14, 20, 300), arc(28, 64, 14, 14, 60, 340), arc(152, 36, 14, 14, 240, 520), arc(152, 64, 14, 14, -160, 120)],
  },
  skull: {
    aspect: 0.9,
    motion: 'sway',
    strokes: [
      s([45, 8], [16, 16], [6, 44], [18, 66], [26, 70], [26, 88], [64, 88], [64, 70], [72, 66], [84, 44], [74, 16], [45, 8]),
      arc(30, 46, 10, 10),
      arc(60, 46, 10, 10),
      l([45, 58], [39, 68], [51, 68], [45, 58]),
      l([38, 88], [38, 78]),
      l([52, 88], [52, 78]),
    ],
  },
  money: {
    aspect: 1,
    motion: 'twinkle',
    strokes: [arc(50, 50, 42, 42), s([64, 34], [52, 28], [38, 32], [38, 44], [50, 50], [62, 56], [62, 68], [48, 72], [36, 66]), l([50, 20], [50, 80])],
  },
  music: { aspect: 0.9, motion: 'bob', strokes: [l([34, 74], [34, 16], [76, 8], [76, 64]), arc(24, 76, 12, 9), arc(66, 66, 12, 9)] },
  wind: {
    aspect: 1.5,
    motion: 'bob',
    strokes: [s([6, 36], [80, 36], [100, 30], [104, 16], [92, 8], [80, 14]), s([6, 58], [110, 58], [132, 64], [136, 78], [124, 88], [110, 82]), l([22, 80], [64, 80])],
  },
  sprout: {
    aspect: 0.9,
    motion: 'sway',
    strokes: [
      s([45, 96], [47, 70], [45, 46]),
      s([45, 60], [30, 58], [14, 44], [12, 30], [28, 32], [42, 46], [45, 60]),
      s([45, 46], [56, 34], [74, 28], [80, 14], [64, 14], [50, 28], [45, 46]),
    ],
  },
  snow: { aspect: 1, motion: 'twinkle', strokes: [l([50, 6], [50, 94]), l([12, 28], [88, 72]), l([12, 72], [88, 28])] },
  trophy: {
    aspect: 1,
    motion: 'sway',
    strokes: [s([24, 10], [26, 40], [38, 56], [50, 60], [62, 56], [74, 40], [76, 10]), l([24, 10], [76, 10]), handle, mirror(100, handle), l([50, 60], [50, 78]), l([34, 78], [66, 78]), l([28, 92], [72, 92])],
  },
  bulb: {
    aspect: 0.75,
    motion: 'pulse',
    strokes: [s([26, 66], [14, 48], [12, 30], [22, 12], [38, 6], [54, 12], [64, 30], [62, 48], [50, 66]), l([26, 74], [50, 74]), l([28, 84], [48, 84]), l([28, 46], [33, 36], [38, 46], [43, 36], [48, 46])],
  },
} satisfies Record<string, Icon>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** The words each icon stands for, in their plain forms (other forms are found by `normalForms`). */
const WORDS: Record<IconName, string> = {
  flame: 'fire fires flame flames burn burning burned burnt blaze blazing ablaze fiery inferno',
  heart: 'heart hearts love loved loves loving lover lovers',
  star: 'star stars starlight',
  sun: 'sun suns sunny sunrise sunset sunshine sunlight',
  moon: 'moon moons moonlight midnight night nights',
  cloud: 'cloud clouds cloudy sky skies',
  rain: 'rain rains raining rainy drizzle',
  bolt: 'lightning thunder storm storms stormy bolt',
  eye: 'eye eyes see seeing seen sight vision look looking stare',
  crown: 'crown crowns king kings queen queens throne royal emperor',
  arrow: 'arrow arrows aim shot shots shoot shooting',
  bow: 'bow bows archer',
  sword: 'sword swords blade blades knife war',
  glasses: 'glasses shades sunglasses',
  chain: 'chain chains chained',
  cross: 'cross crosses',
  wave: 'wave waves sea seas ocean oceans tide tides',
  clock: 'time times clock clocks hour hours minute minutes',
  key: 'key keys lock locked',
  door: 'door doors gate gates',
  road: 'road roads street streets path paths highway',
  hand: 'hand hands palm palms',
  bird: 'bird birds wing wings fly flying feather feathers',
  tear: 'tear tears cry cries crying cried',
  bone: 'bone bones',
  skull: 'skull skulls death dead die dying',
  money: 'money cash gold coin coins dollar dollars rich',
  music: 'music song songs sing singing melody note notes',
  wind: 'wind winds breath breathe breathing breeze air',
  sprout: 'life alive grow growing seed',
  snow: 'snow snowflake cold ice frozen freeze winter',
  trophy: 'trophy victor victors victory win wins winning won winner champion',
  bulb: 'light lights bulb idea bright',
};

/** The built-in set: every word form an icon stands for. */
export const ICON_WORDS: ReadonlyMap<string, IconName> = new Map(
  (Object.entries(WORDS) as [IconName, string][]).flatMap(([name, words]) => words.split(' ').map(w => [w, name] as const)),
);

/**
 * A sung word as it is looked up: lower case, the marks round it dropped (quotes, commas, a "!"), a possessive 's
 * dropped ("victor's" is "victor"); the marks inside it are kept ("red-haired" stays one word).
 */
export const normalOf = (word: string): string =>
  word
    .normalize('NFC')
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/'s$/, '');

/** The forms a word is looked up by, in order: itself, then without a plural or verb ending (-s, -es, -ies, -ing, -ed). */
export const normalForms = (word: string): string[] => {
  const n = normalOf(word);
  if (!n) return [];
  const out = [n];
  const add = (f: string) => f.length >= 2 && !out.includes(f) && out.push(f);
  if (n.endsWith('ies')) add(`${n.slice(0, -3)}y`);
  if (n.endsWith('es')) add(n.slice(0, -2));
  if (n.endsWith('s') && !n.endsWith('ss')) add(n.slice(0, -1));
  if (n.endsWith('ing')) {
    add(n.slice(0, -3));
    add(`${n.slice(0, -3)}e`);
  }
  if (n.endsWith('ed')) {
    add(n.slice(0, -2));
    add(n.slice(0, -1));
  }
  return out;
};

/** The caller's map, from a score's object `{ word: icon }` or text `"word=icon, word: icon"`: a word's normal form to an icon, or null to take it away. */
export const iconMapOf = (given: unknown): Map<string, IconName | null> => {
  const out = new Map<string, IconName | null>();
  const put = (word: unknown, icon: unknown) => {
    if (typeof word !== 'string' || (typeof icon !== 'string' && icon !== null)) return;
    const key = normalOf(word);
    if (!key) return;
    const name = typeof icon === 'string' ? icon.trim().toLowerCase() : '';
    if (!name || name === 'none') out.set(key, null);
    else if (Object.hasOwn(ICONS, name)) out.set(key, name as IconName);
  };
  if (typeof given === 'string')
    for (const pair of given.split(/[,;\n]/)) {
      const [word, icon] = pair.split(/[=:]/);
      if (icon !== undefined) put(word.trim(), icon);
    }
  else if (given && typeof given === 'object' && !Array.isArray(given)) for (const [word, icon] of Object.entries(given)) put(word, icon);
  return out;
};

/** The icon for a sung word: the caller's map first (its exact form, then the other forms), then the built-in set; null for none. */
export const iconFor = (word: string, map: ReadonlyMap<string, IconName | null> = new Map()): IconName | null => {
  const forms = normalForms(word);
  for (const f of forms) if (map.has(f)) return map.get(f) ?? null;
  for (const f of forms) {
    const hit = ICON_WORDS.get(f);
    if (hit) return hit;
  }
  return null;
};

/** A stroke's length along its points, in its icon's units. */
export const lengthOf = (st: Stroke): number => st.pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - st.pts[i - 1][0], p[1] - st.pts[i - 1][1]) : 0), 0);

const r1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** A stroke as an SVG path in its icon's units: a curve through the points (each bend set by its neighbours), or straight runs. */
export const pathOf = (st: Stroke): string => {
  const p = st.pts;
  if (!p.length) return '';
  let d = `M${r1(p[0][0])} ${r1(p[0][1])}`;
  if (!st.smooth || p.length < 3) return d + p.slice(1).map(q => `L${r1(q[0])} ${r1(q[1])}`).join('');
  const closed = Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.5;
  const n = p.length;
  const at = (i: number): Pt => (closed ? p[(((i % (n - 1)) + (n - 1)) % (n - 1))] : p[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${r1(b[0] + (c[0] - a[0]) / 6)} ${r1(b[1] + (c[1] - a[1]) / 6)} ${r1(c[0] - (e[0] - b[0]) / 6)} ${r1(c[1] - (e[1] - b[1]) / 6)} ${r1(c[0])} ${r1(c[1])}`;
  }
  return d;
};
