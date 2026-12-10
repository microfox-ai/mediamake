import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bandColour,
  bandsOf,
  colourSlots,
  cueStart,
  focusSpan,
  focusOrigin,
  keepFocus,
  overlayOpen,
  songLabels,
  spaceActs,
  type Focused,
  framesOf,
  loopTarget,
  loopWindow,
  nextStart,
  positionOf,
  prevStart,
  sampleScore,
  secondsOf,
  sectionAt,
  sectionRows,
  sectionSpans,
  stepFrame,
  styleAt,
  timeAt,
} from './playhead';

/* Invented lines and section names only: no real project's words. */
const base = (label: string) => label.trim().toLowerCase().replace(/-\d+$/, '');
const sections = [
  { label: 'verse-2', from: 30, to: 50 },
  { label: 'intro', from: 0, to: 10 },
  { label: 'verse', from: 10, to: 20 },
  { label: 'chorus', from: 20, to: 30 },
  { label: 'chorus-2', from: 50, to: 60 },
];
const spans = sectionSpans(sections, [], base, 60);

test('sectionSpans: the manifest\'s sections in song order, each with its base name', () => {
  assert.deepEqual(
    spans.map(s => [s.label, s.base, s.from, s.to]),
    [
      ['intro', 'intro', 0, 10],
      ['verse', 'verse', 10, 20],
      ['chorus', 'chorus', 20, 30],
      ['verse-2', 'verse', 30, 50],
      ['chorus-2', 'chorus', 50, 60],
    ],
  );
});

test('sectionSpans: with no sections, runs of lines that name one, each to the next run\'s first line (the last to the song\'s end)', () => {
  const lines = [
    { start: 2, end: 4, metadata: { section: 'Verse' } },
    { start: 5, end: 7, metadata: { section: 'verse' } },
    { start: 8, end: 9 },
    { start: 10, end: 12, metadata: { section: 'chorus-1' } },
    { start: 13, end: 14, metadata: { section: 'verse' } },
  ];
  assert.deepEqual(
    sectionSpans([], lines, base, 20).map(s => [s.label, s.base, s.from, s.to]),
    [
      ['Verse', 'verse', 2, 10],
      ['chorus-1', 'chorus', 10, 13],
      ['verse', 'verse', 13, 20],
    ],
  );
  assert.deepEqual(sectionSpans([], [{ start: 1, end: 2 }], base, 5), [], 'no line names a section: none');
});

test('sectionSpans: a section past the song is cut to it, one wholly after it is left out', () => {
  const cut = sectionSpans([{ label: 'outro', from: 55, to: 70 }, { label: 'tag', from: 61, to: 64 }], [], base, 60);
  assert.deepEqual(cut.map(s => [s.label, s.from, s.to]), [['outro', 55, 60]]);
});

test('sectionAt: the section at a time, from its start up to (not at) its end; null outside them', () => {
  assert.equal(sectionAt(spans, 0)?.label, 'intro');
  assert.equal(sectionAt(spans, 9.99)?.label, 'intro');
  assert.equal(sectionAt(spans, 10)?.label, 'verse');
  assert.equal(sectionAt(spans, 59.9)?.label, 'chorus-2');
  assert.equal(sectionAt(spans, 60), null);
  assert.equal(sectionAt([], 3), null);
});

test('focusSpan: the focused section the playhead is in, else its first; the default is the section the playhead is in', () => {
  assert.equal(focusSpan(spans, 'chorus', 55)?.label, 'chorus-2');
  assert.equal(focusSpan(spans, 'chorus', 5)?.label, 'chorus');
  assert.equal(focusSpan(spans, 'verse', 40)?.label, 'verse-2');
  assert.equal(focusSpan(spans, 'bridge', 5), null, 'a section the song lacks');
  assert.equal(focusSpan(spans, 'default', 25)?.label, 'chorus');
  assert.equal(focusSpan([], 'default', 25), null);
});

test('framesOf and secondsOf: frames and seconds at the frame\'s fps', () => {
  assert.equal(framesOf(2, 30), 60);
  assert.equal(framesOf(1.01, 30), 30);
  assert.equal(framesOf(1 / 60, 30), 1, 'rounded to the nearest frame');
  assert.equal(secondsOf(45, 30), 1.5);
  assert.equal(secondsOf(framesOf(12.5, 24), 24), 12.5);
});

test('loopWindow: a section\'s frames, [start, end), cut to the song', () => {
  assert.deepEqual(loopWindow({ from: 20, to: 30 }, 30, 1800), { start: 600, end: 900 });
  assert.deepEqual(loopWindow({ from: 50, to: 65 }, 30, 1800), { start: 1500, end: 1800 }, 'cut at the song\'s end');
  assert.deepEqual(loopWindow({ from: -2, to: 3 }, 30, 1800), { start: 0, end: 90 }, 'cut at its start');
});

test('loopWindow: a section shorter than half a second still loops, half a second long, never zero frames', () => {
  assert.deepEqual(loopWindow({ from: 10, to: 10.1 }, 30, 1800), { start: 300, end: 315 });
  assert.deepEqual(loopWindow({ from: 10, to: 10 }, 30, 1800), { start: 300, end: 315 });
  // at the song's very end it grows backwards
  assert.deepEqual(loopWindow({ from: 59.95, to: 60 }, 30, 1800), { start: 1785, end: 1800 });
  // a song shorter than half a second loops whole
  assert.deepEqual(loopWindow({ from: 0, to: 0.1 }, 30, 6), { start: 0, end: 6 });
});

test('loopTarget: back to the window\'s start once the playhead leaves it; nothing inside it', () => {
  const w = { start: 600, end: 900 };
  assert.equal(loopTarget(600, w), null);
  assert.equal(loopTarget(899, w), null);
  assert.equal(loopTarget(900, w), 600);
  assert.equal(loopTarget(950, w), 600, 'a skipped frame past the end');
  assert.equal(loopTarget(0, w), 600, 'the player wrapped to the start');
  assert.equal(loopTarget(5, null), null, 'no loop');
});

test('nextStart: the next section\'s start; on the last one it stays', () => {
  assert.equal(nextStart(spans, 0), 10);
  assert.equal(nextStart(spans, 15), 20);
  assert.equal(nextStart(spans, 20), 30, 'at a section\'s start: the one after');
  assert.equal(nextStart(spans, 52), 52, 'on the last section it stays');
  assert.equal(nextStart([], 4), 4);
});

test('prevStart: the start of the section it is in, or the one before when it has only just started; at the very start it stays', () => {
  assert.equal(prevStart(spans, 25), 20, 'well into the chorus: its start');
  assert.equal(prevStart(spans, 20.2), 10, 'just after the chorus starts: the verse');
  assert.equal(prevStart(spans, 0), 0, 'at the very start it stays');
  assert.equal(prevStart(spans, 0.2), 0);
  assert.equal(prevStart([{ label: 'verse', base: 'verse', from: 8, to: 20 }], 5), 0, 'before the first section: the song\'s start');
  assert.equal(prevStart([], 4), 0);
});

test('stepFrame: a frame or a second either way, never off the song', () => {
  assert.equal(stepFrame(100, 1, 1800), 101);
  assert.equal(stepFrame(100, -30, 1800), 70);
  assert.equal(stepFrame(10, -30, 1800), 0);
  assert.equal(stepFrame(1790, 30, 1800), 1799, 'the last frame is the song\'s length less one');
  assert.equal(stepFrame(0, -1, 1800), 0);
});

test('positionOf and timeAt: a time and a 0–1 place on the strip, each kept on the song', () => {
  assert.equal(positionOf(15, 60), 0.25);
  assert.equal(positionOf(-3, 60), 0);
  assert.equal(positionOf(90, 60), 1);
  assert.equal(positionOf(5, 0), 0, 'a song with no length');
  assert.equal(timeAt(0.5, 60), 30);
  assert.equal(timeAt(-0.2, 60), 0);
  assert.equal(timeAt(1.4, 60), 60);
});

test('bandsOf: one band a style, its windows merged where they touch, cut to the song', () => {
  const parts = [{ id: 'soft-fade' }, { id: 'comet-streak' }, { id: 'soft-fade' }];
  const windows = [
    [{ from: -Infinity, to: 19.77 }],
    [{ from: 19.77, to: 29.77 }, { from: 49.77, to: Infinity }],
    [{ from: 29.77, to: 49.77 }],
  ];
  assert.deepEqual(bandsOf(parts, windows, 60), [
    { id: 'soft-fade', windows: [{ from: 0, to: 19.77 }, { from: 29.77, to: 49.77 }] },
    { id: 'comet-streak', windows: [{ from: 19.77, to: 29.77 }, { from: 49.77, to: 60 }] },
  ]);
});

test('bandsOf: two parts of one style side by side (other options) are one window; a window off the song is left out', () => {
  const parts = [{ id: 'rumble' }, { id: 'rumble' }, { id: 'kinetic' }];
  const windows = [[{ from: -Infinity, to: 10 }], [{ from: 10, to: 20 }], [{ from: 20, to: 75 }, { from: 80, to: Infinity }]];
  assert.deepEqual(bandsOf(parts, windows, 60), [
    { id: 'rumble', windows: [{ from: 0, to: 20 }] },
    { id: 'kinetic', windows: [{ from: 20, to: 60 }] },
  ]);
  assert.deepEqual(bandsOf([{ id: 'kinetic' }], [[{ from: -Infinity, to: Infinity }]], 30), [{ id: 'kinetic', windows: [{ from: 0, to: 30 }] }]);
});

test('styleAt: the style drawing at a time; null where none does', () => {
  const bands = [
    { id: 'soft-fade', windows: [{ from: 0, to: 20 }] },
    { id: 'rumble', windows: [{ from: 20, to: 30 }] },
  ];
  assert.equal(styleAt(bands, 0), 'soft-fade');
  assert.equal(styleAt(bands, 19.99), 'soft-fade');
  assert.equal(styleAt(bands, 20), 'rumble');
  assert.equal(styleAt(bands, 31), null);
});

test('sampleScore: sample lines play the focused section\'s style (the default\'s when it has none) as the whole score', () => {
  assert.deepEqual(sampleScore({ default: 'kinetic', chorus: 'rumble' }, 'chorus'), { default: 'rumble' });
  assert.deepEqual(sampleScore({ default: ['kinetic', { size: 2 }] }, 'chorus'), { default: ['kinetic', { size: 2 }] });
  assert.deepEqual(sampleScore({ default: 'kinetic' }, 'default'), { default: 'kinetic' });
});

/* ---------- Space: does the page's Space act here ---------- */

const el = (tag: string, more: Partial<NonNullable<Focused>> = {}): Focused => ({ tag, role: null, type: null, editable: false, keyboard: false, ...more });

test('spaceActs: never while typing (a text field, the search, a textarea, a select, an editable block)', () => {
  assert.equal(spaceActs(el('INPUT', { type: 'text' }), false), false);
  assert.equal(spaceActs(el('INPUT', { type: 'search' }), false), false, 'the search field');
  assert.equal(spaceActs(el('TEXTAREA'), false), false);
  assert.equal(spaceActs(el('SELECT'), false), false);
  assert.equal(spaceActs(el('DIV', { editable: true }), false), false);
});

test('spaceActs: never while a menu or a dialog is open', () => {
  assert.equal(spaceActs(null, true), false, 'an open menu');
  assert.equal(spaceActs(el('BUTTON', { role: 'menuitem' }), true), false);
  assert.equal(spaceActs(el('DIV', { role: 'dialog' }), true), false, 'a dialog');
});

test('spaceActs: on the strip, on a card or a button clicked with the pointer, and with nothing focused, it plays', () => {
  assert.equal(spaceActs(el('DIV', { role: 'slider' }), false), true, 'the strip, after a click');
  assert.equal(spaceActs(el('DIV', { role: 'slider', keyboard: true }), false), true, 'the strip, reached with Tab');
  assert.equal(spaceActs(el('BUTTON'), false), true, 'a card picked with the pointer');
  assert.equal(spaceActs(el('BODY'), false), true, 'nothing focused');
  assert.equal(spaceActs(null, false), true);
});

test('spaceActs: a card or another control reached with the keyboard keeps its own Space', () => {
  assert.equal(spaceActs(el('BUTTON', { keyboard: true }), false), false, 'a card focused with Tab');
  assert.equal(spaceActs(el('A', { keyboard: true }), false), false);
  assert.equal(spaceActs(el('BUTTON', { role: 'tab', keyboard: true }), false), false);
  assert.equal(spaceActs(el('INPUT', { type: 'checkbox', keyboard: true }), false), false);
  assert.equal(spaceActs(el('BUTTON', { role: 'switch' }), false), true, 'another button, clicked');
});

/* ---------- Where a pick plays from ---------- */

const sung = [{ start: 3 }, { start: 6 }];
const song = sectionSpans([{ label: 'intro', from: 0, to: 2 }, { label: 'chorus', from: 20, to: 30 }], [], base, 60);

test('cueStart: whole song, first pick after a song lands: half a second before the first sung line, no loop', () => {
  assert.deepEqual(cueStart({ focus: 'default', first: true, linkAt: null, lines: sung, spans: song, now: 40 }), { from: 2.5, loop: null });
  assert.deepEqual(cueStart({ focus: 'default', first: true, linkAt: null, lines: [{ start: 0.2 }], spans: song, now: 0 }), { from: 0, loop: null }, 'never before 0');
  assert.deepEqual(cueStart({ focus: 'default', first: true, linkAt: null, lines: [], spans: song, now: 9 }), { from: 0, loop: null });
});

test('cueStart: whole song, first pick with the link\'s ?at=: there, no loop', () => {
  assert.deepEqual(cueStart({ focus: 'default', first: true, linkAt: 42, lines: sung, spans: song, now: 0 }), { from: 42, loop: null });
});

test('cueStart: whole song, a later pick keeps the playhead where it is (null), no loop', () => {
  assert.deepEqual(cueStart({ focus: 'default', first: false, linkAt: null, lines: sung, spans: song, now: 25 }), { from: null, loop: null });
});

test('cueStart: a section in focus: its start, looped (or the link\'s ?at= and the section there)', () => {
  const chorus = song.find(s => s.base === 'chorus')!;
  assert.deepEqual(cueStart({ focus: 'chorus', first: false, linkAt: null, lines: sung, spans: song, now: 5 }), { from: 20, loop: chorus });
  assert.deepEqual(cueStart({ focus: 'chorus', first: true, linkAt: 25, lines: sung, spans: song, now: 5 }), { from: 25, loop: chorus });
  assert.deepEqual(cueStart({ focus: 'bridge', first: false, linkAt: null, lines: sung, spans: song, now: 5 }), { from: 5, loop: null }, 'a section the song lacks: plays on');
});

/* ---------- The focus after a pick, and the song's section names ---------- */

test('songLabels: the base names of the manifest\'s sections and of the lines\' own', () => {
  const labels = songLabels([{ label: 'Verse-2', from: 0, to: 5 }], [{ start: 1, end: 2, metadata: { section: 'chant' } }, { start: 3, end: 4 }], base);
  assert.deepEqual([...labels].sort(), ['chant', 'verse']);
  assert.equal(songLabels([], [], base).size, 0);
});

test('keepFocus: a section the new song has stays; one it lacks goes back to the whole song', () => {
  assert.equal(keepFocus('chant', new Set(['chant', 'verse'])), 'chant');
  assert.equal(keepFocus('chant', new Set(['verse'])), 'default');
  assert.equal(keepFocus('chant', new Set()), 'default', 'sample lines have no sections');
  assert.equal(keepFocus('default', new Set()), 'default');
});

/* ---------- The bands' colours ---------- */

test('colourSlots: one colour a style, in the order the styles first draw; neighbours differ; after five it cycles', () => {
  const bands = [
    { id: 'rumble', windows: [{ from: 20, to: 30 }] },
    { id: 'soft-fade', windows: [{ from: 0, to: 20 }, { from: 30, to: 40 }] },
    { id: 'kinetic', windows: [{ from: 40, to: 50 }] },
  ];
  const slots = colourSlots(bands);
  assert.deepEqual([...slots], [['soft-fade', 0], ['rumble', 1], ['kinetic', 2]]);
  assert.deepEqual([...colourSlots(bands)], [...slots], 'the same score, the same colours');
  const colours = ['soft-fade', 'rumble', 'kinetic'].map(id => bandColour(slots.get(id)!));
  assert.equal(new Set(colours).size, 3);
  assert.match(colours[0], /^var\(--chart-\d\)$/);
  assert.equal(bandColour(5), bandColour(0), 'the sixth style takes the first colour again');
  for (let i = 0; i < 5; i++) assert.notEqual(bandColour(i), bandColour(i + 1), `colour ${i} and ${i + 1}`);
});

/* ---------- How focus arrived, and what counts as an open menu ---------- */

/** A pretend element: it contains itself and its children. */
const node = (name: string, parent?: { name: string; contains: (o: unknown) => boolean }) => {
  const self = {
    name,
    contains: (other: unknown): boolean => other === self || (!!other && (other as { parent?: unknown }).parent !== undefined && self.contains((other as { parent?: unknown }).parent)),
    parent,
  };
  return self;
};

test('focusOrigin: a pointerdown then focus on the same element is the pointer\'s', () => {
  const t = focusOrigin();
  const card = node('card');
  t.pointerDown(card);
  t.focusIn(card);
  assert.equal(t.byKeyboard(card), false);
});

test('focusOrigin: focus with no pointerdown before it (Tab, a script, arrows in a list) is the keyboard\'s', () => {
  const t = focusOrigin();
  const card = node('card');
  t.focusIn(card);
  assert.equal(t.byKeyboard(card), true);
});

test('focusOrigin: a pointerdown on A, then Tab to B: B is the keyboard\'s', () => {
  const t = focusOrigin();
  const a = node('a');
  const b = node('b');
  t.pointerDown(a);
  t.focusIn(a);
  t.focusOut(a);
  t.focusIn(b);
  assert.equal(t.byKeyboard(b), true);
  assert.equal(t.byKeyboard(a), true, 'A no longer holds a note');
});

test('focusOrigin: focusout drops the note', () => {
  const t = focusOrigin();
  const card = node('card');
  t.pointerDown(card);
  t.focusIn(card);
  t.focusOut(card);
  assert.equal(t.byKeyboard(card), true);
});

test('focusOrigin: a pointerdown on a child of the card, its focus landing on the card, is the pointer\'s', () => {
  const t = focusOrigin();
  const card = node('card');
  const name = node('name', card);
  t.pointerDown(name);
  t.focusIn(card);
  assert.equal(t.byKeyboard(card), false);
});

test('focusOrigin: a click on the element that already has the keyboard\'s focus makes it the pointer\'s', () => {
  const t = focusOrigin();
  const card = node('card');
  t.focusIn(card);
  t.pointerDown(card);
  assert.equal(t.byKeyboard(card), false);
});

test('overlayOpen: a menu, a dialog, a listbox in a popup, or a popup holding the focus is open; a tooltip never is', () => {
  assert.equal(overlayOpen([]), false);
  assert.equal(overlayOpen([{ role: null, popper: true, holdsFocus: false }]), false, 'a tooltip (a popper wrapper with no menu)');
  assert.equal(overlayOpen([{ role: 'menu', popper: true, holdsFocus: true }]), true);
  assert.equal(overlayOpen([{ role: 'dialog', popper: false, holdsFocus: false }]), true);
  assert.equal(overlayOpen([{ role: 'alertdialog', popper: false, holdsFocus: true }]), true);
  assert.equal(overlayOpen([{ role: 'listbox', popper: true, holdsFocus: false }]), true, 'a select\'s list');
  assert.equal(overlayOpen([{ role: 'listbox', popper: false, holdsFocus: false }]), false, 'a search list always on the page');
  assert.equal(overlayOpen([{ role: null, popper: true, holdsFocus: true }]), true, 'a popover that took the focus');
});

test('sectionRows: each base label once, in song order, with the lines it holds (a line\'s own section first)', () => {
  const lines = [
    { start: 1, end: 2 },
    { start: 12, end: 13 },
    { start: 22, end: 23 },
    { start: 24, end: 25, metadata: { section: 'Bridge' } },
    { start: 32, end: 33 },
    { start: 52, end: 53 },
    { start: 70, end: 71 },
  ];
  assert.deepEqual(sectionRows(sections, lines, base), [
    { label: 'intro', lines: 1 },
    { label: 'verse', lines: 2 },
    { label: 'chorus', lines: 2 },
    { label: 'bridge', lines: 1 },
  ]);
  // no sections at all: no rows
  assert.deepEqual(sectionRows([], [{ start: 1, end: 2 }], base), []);
  // a bare transcript whose lines name their own sections
  assert.deepEqual(
    sectionRows([], [{ start: 5, end: 6, metadata: { section: 'chant' } }, { start: 1, end: 2, metadata: { section: 'Verse-1' } }, { start: 7, end: 8, metadata: { section: 'chant' } }], base),
    [
      { label: 'verse', lines: 1 },
      { label: 'chant', lines: 2 },
    ],
  );
});
