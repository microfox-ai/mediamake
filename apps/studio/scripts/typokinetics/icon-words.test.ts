// icon-words' tests: the conformance tests every style passes, then the style's own, read from what it draws.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { ICON_NAMES, ICON_WORDS, ICONS, iconFor, iconMapOf, normalForms, pathOf } from '../../src/typokinetics/icon-words/icons.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/icon-words/options.ts';
import {
  boxesAt,
  changesOf,
  checked,
  drawAt,
  iconBox,
  wordBox,
  ICON_EARLY,
  KEY_CAP,
  keyCapped,
  overCap,
  SYMBOL_EARLY,
  PART_MARGIN,
  plan,
  type Drawn,
  type StylePlan,
  type WordPose,
} from '../../src/typokinetics/icon-words/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one entry a member clip that differs from the default look (the report has the member → setting table), and the
// option look furthest from it
const VARIANTS: Record<string, unknown>[] = [
  // 1fffb6c80f82 (loosely approximated): up to three icon words of a line each drawn first, then staying beside it
  { most: 3 },
  // 8758787f0317 (approximated): plain shapes stand in letters of a marked word, its other letters dimmed, before it is sung
  { symbols: true },
  // the icon always beside its word, staying with the line
  { place: 'beside' },
];
conform('icon-words', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const say = (o: unknown) => JSON.stringify(o);
const manifestOf = (duration: number, lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line whose words are `step` s apart, each `dur` long, from `start`; `hero` marks words by index. */
const line = (id: string, start: number, text: string, step = 0.3, dur = 0.27, hero: number[] = []): LyricLine => {
  const texts = text.split(' ');
  const words = texts.map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + dur }));
  const html = texts.map((w, i) => (hero.includes(i) ? `<b>${w}</b>` : w)).join(' ');
  return { id, text, start, end: words[words.length - 1].end, words, ...(hero.length && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
/** Lines with given gaps between words (s); each next line 0.03 s after the last word's end. */
const verse = (texts: string[], step: number, from = 2, hero: number[] = []): LyricLine[] => {
  const out: LyricLine[] = [];
  let start = from;
  texts.forEach((t, i) => {
    const l = line(`v${i}`, start, t, step, step - 0.02, hero);
    out.push(l);
    start = l.end + 0.03;
  });
  return out;
};
const planOf = (lines: LyricLine[], options: unknown = {}, o: { region?: Region; fps?: number; duration?: number; manifest?: Manifest } = {}) =>
  plan({
    lines,
    region: o.region ?? REGION,
    options: optionsOf(options),
    manifest: o.manifest ?? manifestOf(o.duration ?? 60),
    fps: o.fps ?? 30,
    measure: STAND_IN_MEASURE,
  });

/** The video's frames at `fps` (song time k / fps) from `from` up to `to`. */
const framesAt = (fps: number, from: number, to: number) => {
  const a = Math.ceil(from * fps - 1e-6);
  const b = Math.floor(to * fps + 1e-6);
  return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => (a + i) / fps);
};
/** A word reads: at 0.9 of its strength or more and at rest (its pop within 12 % of its size). */
const readable = (w: WordPose) => w.opacity >= 0.9 && w.scale >= 0.9 && w.scale <= 1.12;
const endOf = (p: StylePlan) => Math.max(0, ...p.screens.map(s => s.to)) + 0.5;

/** How much of box b covers box a, as a share of a's area. */
const coverOf = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  (Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))) / Math.max(1e-9, a.w * a.h);

/**
 * What breaks the reading bars, from the drawn frames: a word that reads more than 0.2 s after it is sung or shows
 * more than 0.2 s before; a word whole (reading) under 0.25 s counted in frames; an icon still in its word's slot once
 * the word is sung (its box over the word's slot); letter shapes or the word's dimmed letters over 0.2 s early, or still
 * there when the word first reads. [] when nothing does.
 */
const readingProblems = (p: StylePlan, fps: number, songEnd = Infinity): string[] => {
  const out: string[] = [];
  const frames = framesAt(fps, 0, endOf(p));
  const drawn: Drawn[] = frames.map(t => drawAt(p, t));
  const need = Math.ceil(0.25 * fps - 1e-9);
  for (const s of p.screens) {
    for (const w of s.words) {
      let firstDrawn = Infinity;
      let firstRead = Infinity;
      let run = 0;
      let best = 0;
      frames.forEach((t, i) => {
        const pose = drawn[i].words.find(x => x.word === w);
        if (pose) firstDrawn = Math.min(firstDrawn, t);
        if (pose && readable(pose)) {
          firstRead = Math.min(firstRead, t);
          best = Math.max(best, ++run);
        } else run = 0;
      });
      if (!Number.isFinite(firstRead)) {
        out.push(`"${w.text}" (${w.start.toFixed(2)} s) never reads`);
        continue;
      }
      if (s.timed && firstRead > w.start + 0.2 + 1e-6) out.push(`"${w.text}" sung at ${w.start.toFixed(2)} s reads only at ${firstRead.toFixed(3)} s`);
      if (s.timed && firstDrawn < w.start - 0.2 - 1e-6) out.push(`"${w.text}" sung at ${w.start.toFixed(2)} s shows at ${firstDrawn.toFixed(3)} s`);
      if (best < need && s.to < songEnd - 0.1) out.push(`"${w.text}" (${w.start.toFixed(2)} s) is whole for ${best} frames`);
    }
    for (const c of s.icons) {
      if (c.mode !== 'swap') continue;
      const w = s.words[c.word];
      const slot = { x: w.x, y: w.y, w: w.w, h: w.size };
      const at = frames.find((t, i) => {
        const pose = drawn[i].icons.find(x => x.icon === c);
        return t >= w.start - 1e-9 && pose !== undefined && coverOf(slot, iconBox(pose)) > 0.05;
      });
      if (at !== undefined) out.push(`the ${c.name} is still in the slot of "${w.text}" at ${at.toFixed(3)} s, after it is sung at ${w.start.toFixed(2)} s`);
      const early = frames.find((t, i) => t < w.start - ICON_EARLY - 1e-9 && drawn[i].icons.some(x => x.icon === c));
      if (early !== undefined) out.push(`the ${c.name} of "${w.text}" shows at ${early.toFixed(3)} s, over ${ICON_EARLY} s early`);
    }
    if (s.symbols) {
      const w = s.words[s.symbols.word];
      const marks = (i: number) => drawn[i].shapes.some(x => x.screen === s) || drawn[i].pieces.some(x => x.screen === s);
      const firstRead = frames.find((t, i) => drawn[i].words.some(x => x.word === w && readable(x)));
      const at = frames.findIndex(t => t === firstRead);
      if (at >= 0 && marks(at)) out.push(`letter shapes still over "${w.text}" at ${firstRead!.toFixed(3)} s, as it reads`);
      const early = frames.find((t, i) => t < w.start - SYMBOL_EARLY - 1e-9 && marks(i));
      if (early !== undefined) out.push(`letter shapes of "${w.text}" show at ${early.toFixed(3)} s, over ${SYMBOL_EARLY} s early`);
    }
  }
  return out;
};

/** Where each drawn word's centre is at time t, by its line and place in the line (its pop scales it about that centre). */
const slotsOf = (p: StylePlan) => (t: number) =>
  drawAt(p, t).words.map(pose => {
    const b = wordBox(pose);
    return { key: `${pose.screen.id}:${pose.screen.words.indexOf(pose.word)}`, cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
  });
/** Whether any word moved from its slot while its line showed. */
const reflowProblems = (slots: ReturnType<typeof slotsOf>, from: number, to: number, fps: number): string[] => {
  const out: string[] = [];
  const seen = new Map<string, [number, number]>();
  for (const t of framesAt(fps, from, to))
    for (const { key, cx, cy } of slots(t)) {
      const was = seen.get(key);
      if (was && (Math.abs(was[0] - cx) > 0.01 || Math.abs(was[1] - cy) > 0.01)) out.push(`word ${key} moved at ${t.toFixed(3)} s`);
      seen.set(key, [cx, cy]);
    }
  return out;
};

/** The most key-colour arrivals in any one second, read from the drawn frames: a word drawn in the key colour where it was not drawn the frame before. */
const mostKeyInASecond = (p: StylePlan, fps = p.fps): number => {
  const frames = framesAt(fps, 0, endOf(p));
  const arrivals: number[] = [];
  let before = new Set<object>();
  for (const t of frames) {
    const now = new Set<object>(drawAt(p, t).words.filter(x => x.word.key).map(x => x.word));
    if ([...now].some(w => !before.has(w))) arrivals.push(t);
    before = now;
  }
  let most = 0;
  for (let a = 0, b = 0; a < arrivals.length; a++) {
    while (b < arrivals.length && arrivals[b] < arrivals[a] + 1 - 1e-9) b++;
    most = Math.max(most, b - a);
  }
  return most;
};

/** Icons that do not stay until their line clears: each icon is drawn on every frame from its drawing on to the line's fade. */
const lingerProblems = (p: StylePlan, fps = 30): string[] => {
  const out: string[] = [];
  for (const s of p.screens)
    for (const c of s.icons) {
      const gap = framesAt(fps, c.drawn + 1e-6, s.clearFrom - 1e-6).find(t => !drawAt({ ...p, screens: [s] }, t).icons.some(x => x.icon === c));
      if (gap !== undefined) out.push(`the ${c.name} of "${s.words[c.word].text}" has gone at ${gap.toFixed(3)} s, before its line clears at ${s.clearFrom.toFixed(2)} s`);
    }
  return out;
};

/** Icons over a word (more than 15 % of the word's box) once settled beside their word. */
const coverProblems = (p: StylePlan, fps = 30): string[] => {
  const out: string[] = [];
  for (const t of framesAt(fps, 0, endOf(p))) {
    const d = drawAt(p, t);
    for (const ic of d.icons) {
      if (ic.phase !== 'rest') continue;
      for (const wb of d.words) if (coverOf({ x: wb.word.x, y: wb.word.y, w: wb.word.w, h: wb.word.size }, iconBox(ic)) > 0.15) out.push(`the ${ic.icon.name} covers "${wb.word.text}" at ${t.toFixed(2)} s`);
    }
  }
  return out;
};

/** The most changes of the look in any one second, read from the drawn frames (changesOf). */
const mostInASecond = (p: StylePlan) => overCap(changesOf(p)).most;

/** Icons and words outside the region at any frame. */
const regionProblems = (p: StylePlan, region: Region, fps = 30): string[] => {
  const out: string[] = [];
  const e = 0.5;
  const inside = (b: { x: number; y: number; w: number; h: number }) =>
    b.x >= region.x - e && b.y >= region.y - e && b.x + b.w <= region.x + region.width + e && b.y + b.h <= region.y + region.height + e;
  for (const t of framesAt(fps, 0, endOf(p))) {
    const d = drawAt(p, t);
    for (const pose of d.icons) if (!inside(iconBox(pose))) out.push(`the ${pose.icon.name} at ${t.toFixed(2)} s: ${say(iconBox(pose))}`);
    for (const pose of d.shapes) {
      const q = pose.shape;
      if (!inside({ x: q.x - q.s, y: q.y - q.s, w: 2 * q.s, h: 2 * q.s })) out.push(`a ${q.kind} at ${t.toFixed(2)} s`);
    }
    for (const b of boxesAt(p, t)) if (!inside(b)) out.push(`"${b.text}" at ${t.toFixed(2)} s`);
  }
  return out;
};

// ---- the songs the tests read

const FAST_TEXTS = ['a fire in the rain tonight', 'i said my heart is gold', 'a hundred of them coming', 'and a moon in the sky', 'the storm is breaking now'];
const SONGS: Record<string, () => LyricLine[]> = {
  // a fast verse, words 0.2 to 0.4 s apart, lines back to back
  'a fast verse (0.2 s a word)': () => verse(FAST_TEXTS, 0.2, 2, [1]),
  'a fast verse (0.4 s a word)': () => verse(FAST_TEXTS, 0.4, 2, [1]),
  // the back-to-back line at 0.12 s a word, each next line 0.03 s after the last word
  'a back-to-back verse (0.12 s a word)': () => verse(FAST_TEXTS, 0.12),
  // a chant of two-word lines 0.5 s apart
  'a chant of two-word lines': () => Array.from({ length: 20 }, (_, i) => line(`c${i}`, 1 + i * 0.5, ['fire up', 'love it', 'sun up', 'rain down'][i % 4], 0.2, 0.18)),
  // an ordinary verse: lines 0.55 to 1.2 s apart
  'an ordinary verse': () => [
    line('o1', 1, 'make things that spark a fire in you', 0.18, 0.16, [5]),
    line('o2', 2.9, 'my heart beats in the rain', 0.2, 0.18),
    line('o3', 4.3, 'under a silver moon', 0.25, 0.22),
    line('o4', 5.6, 'we chase the morning sun', 0.22, 0.2),
  ],
};

/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

// ---- the matching rule

test('icon-words: a sung word is matched to an icon by its plain form: case, marks round it, a possessive, plurals and -ing/-ed forms', () => {
  const cases: [string, string | null][] = [
    ['fire', 'flame'],
    ['Fire!', 'flame'],
    ['FIRE,', 'flame'],
    ['"love"', 'heart'],
    ["victor's", 'trophy'],
    ['victor’s', 'trophy'],
    ['storms', 'bolt'],
    ['raining', 'rain'],
    ['rained', 'rain'],
    ['skies', 'cloud'],
    ['crowns', 'crown'],
    ['wings,', 'bird'],
    ['tears.', 'tear'],
    ['dying', 'skull'],
    ['red-haired', null],
    ['the', null],
    ['is', null],
    ['', null],
    ['మనసు', null],
    ['心', null],
  ];
  for (const [word, want] of cases) assert.equal(iconFor(word), want, `${word}: ${normalForms(word).join(' ')}`);
});

test("icon-words: a caller's map adds and overrides icons (as an object or as text) and 'none' takes one away", () => {
  assert.equal(iconFor('fire', iconMapOf({ fire: 'star' })), 'star');
  assert.equal(iconFor('Fires!', iconMapOf({ fire: 'star' })), 'star');
  assert.equal(iconFor('cape', iconMapOf({ cape: 'crown' })), 'crown');
  assert.equal(iconFor('love', iconMapOf('night=star, love=none')), null);
  assert.equal(iconFor('night', iconMapOf('night=star, love=none')), 'star');
  assert.equal(iconFor('night', iconMapOf('night: star')), 'star');
  // an icon the set lacks is ignored, the built-in set stands
  assert.equal(iconFor('fire', iconMapOf({ fire: 'no-such-icon' })), 'flame');
  assert.equal(iconMapOf(12345).size, 0);
  // through the options: a score's object map survives the merge and the check
  const o = checked(optionsOf({ icons: { cape: 'crown' } }));
  assert.equal(o.iconMap.get('cape'), 'crown');
  const p = planOf([line('a', 3, 'cape on my back', 0.5, 0.45)], { icons: { cape: 'crown' } });
  assert.deepEqual(p.screens[0].icons.map(c => c.name), ['crown']);
  const none = planOf([line('a', 3, 'a fire burns', 0.5, 0.45)], { icons: 'fire=none, burns=none' });
  assert.deepEqual(none.screens[0].icons, []);
});

test('icon-words: the set has 24 icons or more, each with strokes that make paths, and every word of it names a real icon', () => {
  assert.ok(ICON_NAMES.length >= 24, `${ICON_NAMES.length} icons`);
  for (const name of ICON_NAMES) {
    const icon = ICONS[name];
    assert.ok(icon.strokes.length >= 1 && icon.aspect > 0.3 && icon.aspect <= 2, name);
    for (const st of icon.strokes) {
      assert.match(pathOf(st), /^M[-\d.]+ [-\d.]+([LC][-\d. ]+)+$/, name);
      for (const [x, y] of st.pts) assert.ok(x >= -2 && x <= 100 * icon.aspect + 2 && y >= -2 && y <= 102, `${name}: a point at ${x}, ${y} is outside its box`);
    }
  }
  for (const [word, name] of ICON_WORDS) assert.ok(Object.hasOwn(ICONS, name), `${word} → ${name}`);
});

test('icon-words: which word gets the icon: one a line, the marked word first, else the first match; most raises it', () => {
  const two = line('a', 3, 'the fire and the rain', 0.5, 0.45);
  assert.deepEqual(planOf([two]).screens[0].icons.map(c => c.name), ['flame']);
  const marked = line('a', 3, 'the fire and the rain', 0.5, 0.45, [4]);
  assert.deepEqual(planOf([marked]).screens[0].icons.map(c => c.name), ['rain']);
  assert.deepEqual(planOf([two], { most: 2 }).screens[0].icons.map(c => c.name), ['flame', 'rain']);
  // a line with no icon word, or in a script the set has no words for, builds plain
  assert.deepEqual(planOf([line('a', 3, 'we keep on going', 0.5, 0.45)]).screens[0].icons, []);
  assert.deepEqual(planOf([line('a', 3, 'మనసు 心 పాట', 0.5, 0.45)]).screens[0].icons, []);
});

// ---- the reading rule, on drawn frames

test('icon-words: every word reads within 0.2 s of being sung and is whole 0.25 s in frames; an icon in place has gone as its word is sung', () => {
  for (const look of LOOKS)
    for (const [name, song] of Object.entries(SONGS))
      for (const fps of [24, 30, 60]) {
        const p = planOf(song(), look, { fps });
        assert.deepEqual(readingProblems(p, fps), [], `${say(look)}, ${name}, ${fps} fps`);
      }
});

test('icon-words: on an ordinary verse the icon draws on in its word slot before the word, gives way on time, then stays smaller beside it until the line clears', () => {
  const p = planOf(SONGS['an ordinary verse']());
  const s = p.screens[0];
  const c = s.icons[0];
  assert.equal(c.name, 'flame');
  assert.equal(c.mode, 'swap');
  const w = s.words[c.word];
  assert.equal(w.text, 'fire');
  // it draws in its word's own slot (centred on it)
  assert.ok(Math.abs(c.x + c.w / 2 - (w.x + w.w / 2)) < 1);
  // drawn on over several frames: the share of its strokes grows
  const drawnShares = framesAt(30, c.from, c.leave).map(t => drawAt(p, t).icons.find(x => x.icon === c)?.drawn ?? 0);
  assert.ok(new Set(drawnShares.filter(d => d > 0 && d < 1).map(d => d.toFixed(2))).size >= 3, drawnShares.join(' '));
  assert.ok(drawnShares.some(d => d >= 0.999), 'never fully drawn');
  // the word is not drawn while its icon has the slot to itself, and pops in as the icon slides out (no empty slot)
  for (const t of framesAt(30, c.from + 0.01, w.from - 0.001)) assert.ok(!drawAt(p, t).words.some(x => x.word === w), `"fire" and its icon at ${t}`);
  assert.ok(w.from < c.leave && w.from >= c.leave - 0.2, `the word comes in at ${w.from}, the icon is out at ${c.leave}`);
  assert.ok(drawAt(p, w.start + 0.1).words.some(x => x.word === w && readable(x)));
  // then it sits beside its word, smaller, in the room kept for it, with its motion going on
  const rest = c.rest!;
  assert.ok(rest.x >= w.x + w.w - 1e-6 && rest.h < c.h, say(rest));
  const after = drawAt(p, c.leave + 0.3).icons.find(x => x.icon === c)!;
  assert.equal(after.phase, 'rest');
  assert.ok(Math.abs(after.box.x - rest.x) < 1e-6 && Math.abs(after.box.h - rest.h) < 1e-6);
  // a floor: it is on screen from its drawing on until the line clears, far longer than its time in the slot
  assert.deepEqual(lingerProblems(p), []);
  const shown = framesAt(30, 0, endOf(p)).filter(t => drawAt(p, t).icons.some(x => x.icon === c)).length / 30;
  assert.ok(shown >= s.clearFrom - c.from - 0.05 && shown >= 1, `on screen ${shown.toFixed(2)} s`);
  assert.deepEqual(coverProblems(p), []);
});

test('icon-words: every icon stays until its line clears, in every look and song, and never covers a word once settled', () => {
  for (const look of LOOKS)
    for (const [name, song] of Object.entries(SONGS)) {
      const p = planOf(song(), look);
      assert.deepEqual(lingerProblems(p), [], `${say(look)}, ${name}`);
      assert.deepEqual(coverProblems(p), [], `${say(look)}, ${name}`);
    }
});

test('icon-words: the key colour arrives at most 3 times in any second, the latest in a crowded second plain, on drawn frames', () => {
  // lines with several marked words, close together (a line whose words are all marked has none marked)
  const crowded = [
    line('k1', 1, 'go now go now', 0.12, 0.1, [0, 1, 2]),
    line('k2', 1.6, 'run far run far', 0.12, 0.1, [0, 1, 2]),
    line('k3', 3, 'one two three', 0.3, 0.28, [0]),
  ];
  for (const fps of [24, 30, 60]) {
    const p = planOf(crowded, {}, { fps });
    assert.ok(mostKeyInASecond(p) <= KEY_CAP, `${fps} fps: ${mostKeyInASecond(p)} key arrivals in a second`);
    // the earliest keep the key colour, some later ones are plain, and a marked word a second on has it again
    const words = p.screens.flatMap(s => s.words);
    assert.ok(words[0].key && words[1].key);
    assert.ok(words.some(w => w.hero && !w.key));
    assert.ok(p.screens.at(-1)!.words[0].key);
  }
  for (const look of LOOKS) for (const [name, song] of Object.entries(SONGS)) assert.ok(mostKeyInASecond(planOf(song(), look)) <= KEY_CAP, `${say(look)}, ${name}`);
});

test('icon-words: where the song leaves no room before the word, the icon sits beside it, in its own slot, and never covers a word', () => {
  // the line's first word, right after the line before (no gap): beside
  const lines = [line('a', 1, 'we run and run', 0.25, 0.23), line('b', 2.03, 'fire in the hole', 0.25, 0.23)];
  const p = planOf(lines);
  const c = p.screens[1].icons[0];
  assert.equal(c.mode, 'beside');
  const w = p.screens[1].words[c.word];
  assert.ok(c.x >= w.x + w.w - 1e-6, 'the icon sits after its word');
  for (const t of framesAt(30, 1, 5)) {
    const d = drawAt(p, t);
    for (const ic of d.icons) {
      const b = iconBox(ic);
      for (const wb of boxesAt(p, t)) {
        const ov = Math.max(0, Math.min(b.x + b.w, wb.x + wb.w) - Math.max(b.x, wb.x)) * Math.max(0, Math.min(b.y + b.h, wb.y + wb.h) - Math.max(b.y, wb.y));
        assert.ok(ov <= 0.15 * wb.w * wb.h, `the icon covers "${wb.text}" at ${t.toFixed(2)} s`);
      }
    }
  }
  // the beside icon stays until the line clears
  const s = p.screens[1];
  assert.ok(drawAt(p, s.clearFrom - 0.02).icons.some(x => x.icon === c));
});

test('icon-words: nothing re-flows: a word stays in its slot from its arrival until its line clears, also as an icon gives way', () => {
  for (const look of LOOKS)
    for (const [name, song] of Object.entries(SONGS)) {
      const p = planOf(song(), look);
      assert.deepEqual(reflowProblems(slotsOf(p), 0, endOf(p), 30), [], `${say(look)}, ${name}`);
    }
});

test('icon-words: the look changes at most 3 times in any second (line arrivals, icons arriving and giving way), read from the drawn frames', () => {
  for (const look of LOOKS)
    for (const [name, song] of Object.entries(SONGS))
      for (const fps of [24, 30, 60]) {
        const p = planOf(song(), look, { fps });
        // a song whose own lines come more than 3 a second is the song's; the icons never add to it
        const changes = changesOf(p);
        for (let a = 0, b = 0; a < changes.length; a++) {
          while (b < changes.length && changes[b].t < changes[a].t + 1 - 1e-9) b++;
          if (b - a > 3) assert.ok(changes.slice(a, b).every(c => c.line && !c.keys.length), `${say(look)}, ${name}, ${fps} fps: ${b - a} changes from ${changes[a].t.toFixed(2)} s with icons in them`);
        }
        if (name !== 'a chant of two-word lines') assert.ok(mostInASecond(p) <= 3, `${say(look)}, ${name}: ${mostInASecond(p)} changes in a second`);
      }
});

test("icon-words: an icon's motion in place is slow and small: no brightness change, the ink's area within 5 %", () => {
  const p = planOf([line('a', 3, 'my heart is on fire tonight', 0.5, 0.45, [4])], { place: 'beside', most: 2 });
  const icons = p.screens[0].icons;
  assert.equal(icons.length, 2);
  for (const c of icons) {
    const poses = framesAt(30, c.drawn + 0.3, p.screens[0].clearFrom - 0.01).map(t => drawAt(p, t).icons.find(x => x.icon === c)!);
    assert.ok(poses.length > 20);
    for (const x of poses) {
      assert.equal(x.opacity, 1);
      assert.ok(Math.abs(x.sx * x.sy - 1) <= 0.05, `${c.name}: area × ${(x.sx * x.sy).toFixed(3)}`);
    }
    // it does move (the motion is there), slowly: at most one cycle in 1.25 s
    const moves = poses.map(x => x.rotate + x.dy + x.skew + x.sx + x.sy);
    assert.ok(Math.max(...moves) - Math.min(...moves) > 0.01, `${c.name} never moves`);
    let turns = 0;
    for (let i = 2; i < moves.length; i++) if ((moves[i] - moves[i - 1]) * (moves[i - 1] - moves[i - 2]) < 0) turns++;
    const seconds = poses.length / 30;
    assert.ok(turns <= Math.ceil((2 * seconds) / 1.25) + 2, `${c.name}: ${turns} turns in ${seconds.toFixed(2)} s`);
  }
});

test('icon-words: icons, shapes and words stay inside the region: a narrow one, a wide one and 300 × 200', () => {
  const regions: Region[] = [
    { x: 100, y: 40, width: 260, height: 1000 },
    { x: 0, y: 700, width: 1920, height: 300 },
    { x: 810, y: 440, width: 300, height: 200 },
    REGION,
  ];
  const lines = [
    line('a', 1, 'a fire in the night', 0.5, 0.45, [1]),
    line('b', 4, 'glasses on', 0.5, 0.45),
    line('c', 6, 'one two three four five six seven eight nine with a crown', 0.3, 0.28, [11]),
    line('d', 11, 'arrow', 0.5, 0.45),
    line('e', 13, 'my golden heart', 0.5, 0.45, [1]),
  ];
  for (const look of LOOKS) for (const region of regions) assert.deepEqual(regionProblems(planOf(lines, look, { region }), region), [], `${say(look)} in ${say(region)}`);
});

test('icon-words: the icon scales with the row', () => {
  const big = planOf([line('a', 3, 'a fire', 0.5, 0.45)], { size: 0.16 }).screens[0];
  const small = planOf([line('a', 3, 'a fire', 0.5, 0.45)], { size: 0.06 }).screens[0];
  assert.ok(Math.abs(big.icons[0].h / big.size - small.icons[0].h / small.size) < 0.05);
  assert.ok(big.icons[0].h > small.icons[0].h * 2);
});

// ---- the edge cases

test('icon-words: one word a line (an icon word), a very long word, a line of 8 words or more, two icon words in a line', () => {
  const one = planOf([line('a', 3, 'fire', 0.5, 0.45)]);
  assert.equal(one.screens[0].icons[0].mode, 'swap');
  assert.deepEqual(readingProblems(one, 30), []);
  const long = planOf([line('a', 3, 'supercalifragilisticexpialidocious fire', 0.5, 0.45)], {}, { region: { x: 810, y: 440, width: 300, height: 200 } });
  assert.deepEqual(regionProblems(long, { x: 810, y: 440, width: 300, height: 200 }), []);
  const eight = planOf([line('a', 3, 'we ran along the road beside the open sea tonight', 0.3, 0.28)]);
  assert.ok(eight.screens[0].rows >= 1 && eight.screens[0].rows <= 3);
  assert.deepEqual(readingProblems(eight, 30), []);
  const two = planOf([line('a', 3, 'the fire and the rain', 0.5, 0.45)], { most: 2 });
  assert.equal(two.screens[0].icons.length, 2);
  assert.deepEqual(readingProblems(two, 30), []);
});

test('icon-words: an icon word first in the song at 0 s: nothing before 0 s, the icon beside its word', () => {
  const p = planOf([line('a', 0, 'fire walk with me', 0.4, 0.38)], {}, { duration: 10 });
  assert.equal(p.screens[0].icons[0].mode, 'beside');
  for (const t of [-0.5, -0.1, -1 / 30]) assert.deepEqual(drawAt(p, t), { words: [], icons: [], shapes: [], pieces: [] });
  assert.ok(p.screens[0].from >= 0);
});

test('icon-words: a line with no word times shows whole from its start, its icon beside the word', () => {
  const l = { id: 'n', text: 'a fire in the night', start: 3, end: 6, words: [] } as unknown as LyricLine;
  const p = planOf([l]);
  const s = p.screens[0];
  assert.equal(s.icons[0].mode, 'beside');
  const at = boxesAt(p, 3.3).map(b => b.text);
  assert.deepEqual(at, ['a', 'fire', 'in', 'the', 'night']);
  assert.ok(drawAt(p, 3.3).icons.length === 1);
  assert.ok(boxesAt(p, 5.9).length === 5);
});

test('icon-words: an empty line, overlapping lines, a slow line, and 24 and 60 fps', () => {
  const empty = planOf([{ id: 'e', text: '', start: 1, end: 2, words: [] } as unknown as LyricLine, line('a', 3, 'my heart', 0.5, 0.45)]);
  assert.equal(empty.screens.length, 1);
  const overlap = planOf([line('a', 1, 'a fire burns here', 0.5, 0.45), line('b', 2, 'the rain comes down', 0.5, 0.45)]);
  for (const t of framesAt(30, 0, 6)) assert.ok(new Set(drawAt(overlap, t).words.map(w => w.screen.id)).size <= 1, `two lines at ${t}`);
  // a slow line stays while it is sung
  const slow = line('s', 2, 'the sun goes down', 1.5, 1.4);
  const p = planOf([slow, line('t', 12, 'and on', 0.4, 0.3)]);
  for (const t of framesAt(30, 2.1, slow.end)) assert.ok(boxesAt(p, t).length > 0, `nothing at ${t.toFixed(2)} s while the slow line is sung`);
  for (const fps of [24, 60]) assert.deepEqual(readingProblems(planOf(SONGS['an ordinary verse'](), {}, { fps }), fps), [], `${fps} fps`);
});

test('icon-words: letter shapes (symbols) stand in letters of a marked word with its other letters dimmed, only in the early window, and the word reads whole and plain on time', () => {
  const p = planOf([line('a', 3, 'we go to glory now', 0.45, 0.4, [3])], { symbols: true });
  const s = p.screens[0];
  assert.ok(s.symbols, 'no letter shapes');
  const q = s.symbols!;
  const w = s.words[q.word];
  assert.equal(w.text, 'glory');
  assert.ok(q.shapes.length >= 1 && q.shapes.length <= 3);
  for (const sh of q.shapes) assert.ok(sh.x > w.x && sh.x < w.x + w.w, 'a shape outside its word');
  assert.ok(q.shapes.some(sh => sh.kind === 'circle'), 'the o of glory is a circle');
  assert.ok(q.to <= w.start + 1e-9 && q.from >= w.start - SYMBOL_EARLY - 1e-9 && q.to - q.from >= 0.15 - 1e-9);
  // the shapes stand over their letters while the word's other letters show, dimmed, at their own places
  const mid = drawAt(p, (q.from + q.to) / 2);
  assert.equal(mid.shapes.length, q.shapes.length);
  assert.equal(mid.pieces.map(x => x.piece.text).join('').length + q.shapes.length, 'glory'.length);
  assert.ok(mid.pieces.length >= 1);
  for (const x of mid.pieces) assert.ok(x.opacity < 0.7 && x.piece.x >= w.x - 1e-6 && x.piece.x + x.piece.w <= w.x + w.w + 1e-6);
  assert.ok(!mid.words.some(x => x.word === w));
  // the pieces are lyric text in the boxes
  const pieceTexts = new Set(q.pieces.map(x => x.text));
  assert.ok(boxesAt(p, (q.from + q.to) / 2).some(b => pieceTexts.has(b.text)));
  assert.deepEqual(readingProblems(p, 30), []);
  // off by default, and never on a line that has an icon
  assert.equal(planOf([line('a', 3, 'we go to glory now', 0.45, 0.4, [3])]).screens[0].symbols, null);
  assert.equal(planOf([line('a', 3, 'we go to glory in fire', 0.45, 0.4, [3])], { symbols: true }).screens[0].symbols, null);
});

test('icon-words: each variant plans a different look from the default, and a wrong option falls back to it', () => {
  const lines = [line('a', 3, 'the fire and the rain', 0.45, 0.4), line('b', 6, 'we go to glory now', 0.45, 0.4, [3])];
  const base = JSON.stringify(planOf(lines).screens);
  for (const v of VARIANTS) assert.notEqual(JSON.stringify(planOf(lines, v).screens), base, say(v));
  for (const given of [{ place: 'spin' }, { most: 'lots' }, { size: 'x' }, { symbols: 'yes' }, { colour: 7 }, { icons: 12345 }, { hold: null }])
    assert.equal(JSON.stringify(planOf(lines, given).screens), base, say(given));
  assert.equal(checked({ most: 9 }).most, 3);
  assert.equal(checked({ colour: '#00ff88' }).colour, '#00ff88');
  assert.equal(checked({ colour: 'not a colour' }).colour, '');
});

test('icon-words: hold really lengthens the time a line stays', () => {
  const l = [line('a', 3, 'the sun is up', 0.3, 0.28)];
  assert.ok(planOf(l, { hold: 2 }).screens[0].clearFrom >= planOf(l).screens[0].clearFrom + 1.99);
});

// ---- the bars fail when broken (each check above finds a broken plan)

test('icon-words: the checks catch a broken plan: an icon left in its slot, a late word, a short whole, a moved word, the cap, the region', () => {
  const fresh = () => planOf(SONGS['an ordinary verse']());
  // an icon left in its word's slot past the moment it is sung (it never settles beside)
  const a = fresh();
  a.screens[0].icons[0].rest = null;
  assert.ok(readingProblems(a, 30).some(x => x.includes('still in the slot')));
  // an icon that goes as its word comes in (the old swap) instead of staying with the line
  const gone = fresh();
  gone.screens[0].icons[0].to = gone.screens[0].icons[0].leave;
  assert.ok(lingerProblems(gone).length > 0);
  // an icon settled over the next word
  const over = fresh();
  const oc = over.screens[0].icons[0];
  const next = over.screens[0].words[oc.word + 1];
  oc.rest = { ...oc.rest!, x: next.x, y: next.y };
  assert.ok(coverProblems(over).length > 0);
  // the key colour without its cap
  const crowded = [line('k1', 1, 'go now go now', 0.12, 0.1, [0, 1, 2]), line('k2', 1.6, 'run far run far', 0.12, 0.1, [0, 1, 2])];
  const capped = planOf(crowded);
  const raw = { ...capped, screens: capped.screens.map(s => ({ ...s, words: s.words.map(w => ({ ...w, key: w.hero })) })) };
  assert.ok(mostKeyInASecond(raw) > KEY_CAP && mostKeyInASecond(keyCapped(raw)) <= KEY_CAP);
  // letter shapes left over the word as it reads, and shown too early
  const sym = planOf([line('a', 3, 'we go to glory now', 0.45, 0.4, [3])], { symbols: true });
  sym.screens[0].symbols!.to += 0.3;
  assert.ok(readingProblems(sym, 30).some(x => x.includes('as it reads')));
  const symEarly = planOf([line('a', 3, 'we go to glory now', 0.45, 0.4, [3])], { symbols: true });
  symEarly.screens[0].symbols!.from -= 0.2;
  assert.ok(readingProblems(symEarly, 30).some(x => x.includes('early')));
  // a word that comes in 0.3 s late
  const b = fresh();
  b.screens[1].words[2].from = b.screens[1].words[2].start + 0.3;
  assert.ok(readingProblems(b, 30).some(x => x.includes('reads only at')));
  // a line cut 0.1 s after its last word came in
  const d = fresh();
  const s = d.screens[1];
  s.to = s.clearFrom = Math.max(...s.words.map(w => w.from)) + 0.1;
  assert.ok(readingProblems(d, 30).some(x => x.includes('whole for')));
  // a word that moves when its icon gives way
  const e = fresh();
  const shifted = fresh();
  const at = shifted.screens[0].icons[0].leave;
  shifted.screens[0].words[0].x += 12;
  assert.deepEqual(reflowProblems(slotsOf(e), 0, 4, 30), []);
  assert.ok(reflowProblems(t => (t < at ? slotsOf(e)(t) : slotsOf(shifted)(t)), 0, 4, 30).length > 0);
  // the cap: four line arrivals in a second
  const g = planOf(Array.from({ length: 4 }, (_, i) => line(`q${i}`, 1 + i * 0.24, 'go', 0.1, 0.08)));
  assert.ok(mostInASecond(g) > 3);
  // the region: an icon pushed out
  const h = fresh();
  h.screens[0].icons[0].x = REGION.x - 40;
  assert.ok(regionProblems(h, REGION).length > 0);
  // the region: an icon settled outside it, after its word
  const r = fresh();
  r.screens[0].icons[0].rest!.x = REGION.x + REGION.width - 5;
  assert.ok(regionProblems(r, REGION).length > 0);
});

// ---- on the demo song and in a score

test('icon-words: on the demo song the default sheet shows several icons, every word reads in time and the cap holds', { skip: !demo }, () => {
  for (const look of LOOKS) {
    const p = planOf(demo!.lyrics, look, { manifest: manifestOf(demo!.audio.duration) });
    assert.deepEqual(readingProblems(p, 30, demo!.audio.duration), [], say(look));
    assert.ok(mostInASecond(p) <= 3, `${say(look)}: ${mostInASecond(p)} changes in a second`);
    assert.ok(mostKeyInASecond(p) <= KEY_CAP, `${say(look)}: ${mostKeyInASecond(p)} key-colour arrivals in a second`);
    assert.deepEqual(lingerProblems(p), [], say(look));
  }
  const p = planOf(demo!.lyrics, {}, { manifest: manifestOf(demo!.audio.duration) });
  const inSheet = p.screens.filter(s => s.from >= 13.5 && s.from < 23.5).flatMap(s => s.icons);
  assert.ok(inSheet.length >= 3, `${inSheet.length} icons from 13.5 to 23.5 s`);
  assert.ok(inSheet.some(c => c.mode === 'swap'), 'no icon in place from 13.5 to 23.5 s');
});

test("icon-words: in a score, a part's line is gone before another part's next line can start, never before it is whole for 0.25 s", { skip: !demo }, () => {
  const fps = 30;
  const frame = 1 / fps;
  for (const base of [{}, { place: 'beside' }, { hold: 1.5 }, { most: 3, symbols: true }]) {
    const scores = [
      { default: ['icon-words', base], chorus: ['icon-words', { ...base, size: 0.1 }] },
      { default: ['icon-words', base], verse: ['icon-words', { ...base, place: 'beside' }], chant: ['icon-words', { ...base, most: 2 }] },
    ] as unknown as Parameters<typeof splitByScore>[2][];
    for (const score of scores) {
      const parts = splitByScore(demo!.lyrics, demo!.sections, score, ['icon-words']);
      assert.ok(parts.length >= 2);
      const plans = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: demo!, fps, measure: STAND_IN_MEASURE }));
      const what = say(score);
      plans.forEach((p, i) => {
        const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.filter(l => l.text.trim()).map(l => l.start));
        const lineStart = new Map(parts[i].lines.map(l => [l.id, l.start]));
        assert.deepEqual(readingProblems(p, fps, demo!.audio.duration), [], `${what}, part ${i}`);
        for (const s of p.screens) {
          const shown = framesAt(fps, s.from - frame, s.to + 0.5).filter(t => {
            const d = drawAt({ ...p, screens: [s] }, t);
            return d.words.length || d.icons.length || d.shapes.length;
          });
          const gone = (shown.at(-1) ?? s.from) + frame;
          const own = lineStart.get(s.id)!;
          const next = Math.min(...others.filter(t => t > own + 1e-6));
          const ownNext = p.screens.find(r => r.from > s.from);
          const lastFrom = Math.max(...s.words.map(w => w.from));
          if (Number.isFinite(next) && (!ownNext || ownNext.from > next + 1e-6) && next - PART_MARGIN - frame > lastFrom + 0.25 + 0.2)
            assert.ok(gone <= next - PART_MARGIN + 1e-6, `${what}: the line at ${s.from.toFixed(2)} s stays to ${gone.toFixed(3)} s; another part's line starts at ${next.toFixed(3)} s`);
        }
      });
      let both = 0;
      for (const t of framesAt(fps, 0, demo!.audio.duration)) {
        const lit = plans.filter(p => {
          const d = drawAt(p, t);
          return d.words.length || d.icons.length || d.shapes.length;
        }).length;
        both = lit > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `${what}: two parts drawn at once at ${t.toFixed(3)} s`);
      }
    }
  }
});

test('icon-words: without the part bound (an empty manifest.lyrics) a part would stay into the next part, which is what the bound stops', { skip: !demo }, () => {
  const parts = splitByScore(demo!.lyrics, demo!.sections, { default: ['icon-words', {}], chorus: ['icon-words', { size: 0.1 }] } as never, ['icon-words']);
  const bounded = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: demo!, fps: 30, measure: STAND_IN_MEASURE }));
  const loose = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: { ...demo!, lyrics: [] }, fps: 30, measure: STAND_IN_MEASURE }));
  const overlapFrames = (plans: StylePlan[]) =>
    framesAt(30, 0, demo!.audio.duration).filter(t => plans.filter(p => drawAt(p, t).words.length || drawAt(p, t).icons.length).length > 1).length;
  assert.ok(overlapFrames(loose) > overlapFrames(bounded), `${overlapFrames(loose)} frames of two parts unbounded, ${overlapFrames(bounded)} bounded`);
});
