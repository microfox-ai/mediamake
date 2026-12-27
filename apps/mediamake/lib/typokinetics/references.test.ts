import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildReferences, buildShelf, REFERENCE_KEYS, REFERENCE_UNSAFE } from '../../../../tools/typokinetics.mjs';
import { askFor, closestStyles, groupWords, listedBy, parseReferences, readNotes, readStudyFolder, refKey, searchReferences, sheetOf, stylesFor, wordsOf, type Reference } from './references';
import type { ShelfCard } from './shelf';

const here = path.dirname(fileURLToPath(import.meta.url));
const studioDir = path.resolve(here, '../../../studio');
const committed = JSON.parse(fs.readFileSync(path.join(here, 'references.json'), 'utf8')) as { schema: string; records: Record<string, unknown>[] };

const card = (id: string, name: string, rest: Partial<ShelfCard> = {}): ShelfCard => ({ id, name, about: '', scripts: ['latin'], ...rest });
const cards: ShelfCard[] = [
  card('bar-sweep', 'Bar sweep', { traits: { unit: 'word', lead: 'graphics' }, tags: ['bar'], references: { pins: ['aaa111', 'bbb222'] } }),
  card('neon-sign', 'Neon sign', { traits: { unit: ['word', 'phrase'], lead: 'material' }, tags: ['neon'], references: { pins: ['bbb222'] } }),
  card('glow-word', 'Glow word', { traits: { unit: 'word', lead: 'material', material: 'glow' } }),
  card('chrome-word', 'Chrome word', { traits: { unit: 'word', lead: 'material', material: 'chrome' }, tags: ['neon'] }),
  card('flat-word', 'Flat word', { traits: { unit: 'word', lead: 'material' } }),
  card('letter-glow', 'Letter glow', { traits: { unit: 'letter', lead: 'material' } }),
];
const ref = (id: string, rest: Partial<Reference> = {}): Reference => ({ id, group: 'neon-text-animation', tags: [], ...rest });

/* ---------- The styles that cover a record ---------- */

test('stylesFor: the styles whose card lists the id, and none for an id no card lists', () => {
  assert.deepEqual(stylesFor('bbb222', cards).map(c => c.id), ['bar-sweep', 'neon-sign']);
  assert.deepEqual(stylesFor('aaa111', cards).map(c => c.id), ['bar-sweep']);
  assert.deepEqual(stylesFor('zzz999', cards), []);
});

test('closestStyles: both the unit and the lead must match, three at most, those sharing its tags first', () => {
  const closest = closestStyles(ref('x', { unit: 'word', lead: 'material', tags: ['neon'] }), cards);
  assert.equal(closest.length, 3);
  assert.equal(closest[0].id, 'chrome-word'); // its tag "neon" is the record's
  assert.ok(closest.every(c => c.id !== 'letter-glow' && c.id !== 'bar-sweep'));
  assert.deepEqual(closestStyles(ref('x', { unit: 'letter', lead: 'graphics' }), cards), []);
  assert.deepEqual(closestStyles(ref('x', { unit: 'word' }), cards), []);
});

test('wordsOf: unit, lead, then tags, each word once', () => {
  assert.deepEqual(wordsOf(ref('x', { unit: 'block', lead: 'graphics', tags: ['block', 'graphics', 'neon', 'neon'] })), ['block', 'graphics', 'neon']);
  assert.deepEqual(wordsOf(ref('x', { tags: ['glow'] })), ['glow']);
});

test('listedBy: one record for each id a card lists, an id in two groups once', () => {
  const records = [ref('aaa111', { group: 'g1' }), ref('bbb222', { group: 'g1' }), ref('aaa111', { group: 'g2' }), ref('ccc333')];
  assert.deepEqual(listedBy(records, cards[0]).map(refKey), ['g1/aaa111', 'g1/bbb222']);
  assert.deepEqual(listedBy(records, undefined), []);
});

/* ---------- Search ---------- */

test('searchReferences: every word must be found, the words above the group; the notes only when given', () => {
  const records = [
    ref('aaa111', { group: 'glitch-text-animation', unit: 'word', lead: 'enter', tags: ['glitch'] }),
    ref('bbb222', { group: 'neon-text-animation', unit: 'phrase', lead: 'material', tags: ['neon', 'glow'] }),
    ref('ccc333', { group: 'kinetic-typography', unit: 'letter', lead: 'material', tags: ['glow'] }),
  ];
  assert.deepEqual(searchReferences(records, '').map(r => r.id), ['aaa111', 'bbb222', 'ccc333']);
  assert.deepEqual(searchReferences(records, 'GLOW material').map(r => r.id), ['bbb222', 'ccc333']);
  assert.deepEqual(searchReferences(records, 'neon').map(r => r.id), ['bbb222']);
  assert.deepEqual(searchReferences(records, 'kinetic').map(r => r.id), ['ccc333']);
  assert.deepEqual(searchReferences(records, 'bbb2').map(r => r.id), ['bbb222']);
  assert.deepEqual(searchReferences(records, 'shimmer'), []);
  const notes = readNotes([{ id: 'ccc333', group: 'kinetic-typography', what: 'Letters shimmer up one by one', layout: 'centred' }]);
  assert.deepEqual(searchReferences(records, 'shimmer', notes).map(r => r.id), ['ccc333']);
});

/* ---------- Notes read from the person's own folder ---------- */

test('readNotes: only string fields of records with an id and a group, by group and id; anything else is no notes', () => {
  const notes = readNotes([{ id: 'a1', group: 'g', what: 'Words rise', enter: 5, tags: ['x'] }, { id: 7 }, null, 'text']);
  assert.deepEqual([...notes.keys()], ['g/a1']);
  assert.deepEqual(notes.get('g/a1'), { what: 'Words rise' });
  assert.equal(readNotes({ not: 'a list' }).size, 0);
});

test('askFor: the group in plain words, and the notes only when the folder gave them', () => {
  const r = ref('abc123', { group: 'neon-text-animation' });
  assert.equal(groupWords('_loose'), 'loose');
  assert.equal(askFor(r), 'Make a typokinetic style from reference abc123 (neon text animation): build it in a project first, then lift it to the shelf with its card.');
  assert.equal(askFor(r, { what: 'A word glows on' }), 'Make a typokinetic style from reference abc123 (A word glows on): build it in a project first, then lift it to the shelf with its card.');
  assert.equal(refKey(r), 'neon-text-animation/abc123');
});

/* ---------- The build ---------- */

const study = (records: unknown[], sources?: [string, unknown][]) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'study-'));
  fs.mkdirSync(path.join(dir, 'notes'));
  fs.writeFileSync(path.join(dir, 'notes', 'all.json'), JSON.stringify(records));
  let src: string | undefined;
  if (sources) {
    src = fs.mkdtempSync(path.join(os.tmpdir(), 'sources-'));
    fs.mkdirSync(path.join(src, 'g', 'videos'), { recursive: true });
    for (const [name, body] of sources) fs.writeFileSync(path.join(src, 'g', 'videos', name), JSON.stringify(body));
  }
  return { dir, src };
};
const fakeShelf = { traits: { unit: ['word', 'letter'], lead: ['material', 'enter'] }, styles: [{ tags: ['Neon'], traits: { unit: 'word', material: ['glow'] } }] };

test('buildReferences: only id, group, a shelf unit and lead and shelf tags; the notes words never go in', () => {
  const { dir } = study([
    { id: 'aa11', group: 'g', what: 'The word "LOVE" by @someone', layout: 'centred', unit: 'word', lead: 'material', tags: ['NEON', 'Glow', 'Brand X'], timed_to: 'lyrics', misfit: '' },
    { id: 'bb22', group: 'g', what: 'x', unit: 'cant-tell', lead: 'other: tutorial', tags: 'neon, glow' },
  ]);
  const built = buildReferences(dir, fakeShelf);
  assert.deepEqual(built.records, [
    { id: 'aa11', group: 'g', unit: 'word', lead: 'material', tags: ['neon', 'glow'] },
    { id: 'bb22', group: 'g', tags: [] },
  ]);
});

test('buildReferences: a pin only from a source file naming the clip’s own https page, never a search page', () => {
  const { dir, src } = study(
    [{ id: 'aa11', group: 'g' }, { id: 'bb22', group: 'g' }, { id: 'cc33', group: 'g' }],
    [
      ['aa11ffee.mp4.source.json', { url: 'https://media.example/aa11ffee.mp4', pageUrl: 'https://www.pinterest.com/pin/123/' }],
      ['bb22ffee.mp4.source.json', { url: 'https://media.example/bb22ffee.mp4', pageUrl: 'https://www.pinterest.com/search/pins/?q=kinetic' }],
      ['cc33ffee.source.json', { pageUrl: 'http://www.pinterest.com/pin/456/' }],
    ],
  );
  const built = buildReferences(dir, fakeShelf, src);
  assert.deepEqual(built.records.map(r => r.pin), ['https://www.pinterest.com/pin/123/', undefined, undefined]);
});

test('buildReferences: a record with an unsafe id or group stops the build', () => {
  assert.throws(() => buildReferences(study([{ id: '../x', group: 'g' }]).dir, fakeShelf), /safe id/);
  assert.throws(() => buildReferences(study([{ id: 'aa', group: 'G/x' }]).dir, fakeShelf), /safe group/);
});

/* ---------- The committed file ---------- */

test('references.json: no record has a key outside the list, and parseReferences reads every record', () => {
  assert.equal(committed.schema, 'mediamake.typokinetics-references/v1');
  assert.ok(committed.records.length >= 534);
  for (const record of committed.records) {
    const extra = Object.keys(record).filter(key => !REFERENCE_KEYS.includes(key));
    assert.deepEqual(extra, [], String(record.id));
  }
  assert.deepEqual(REFERENCE_KEYS, ['id', 'group', 'unit', 'lead', 'tags', 'pin']);
  assert.equal(parseReferences(committed).length, committed.records.length);
});

test('references.json: no string anywhere holds a quote, an @ or an upper-case letter', () => {
  const strings: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === 'string') strings.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object')
      for (const [key, inner] of Object.entries(value)) {
        strings.push(key);
        walk(inner);
      }
  };
  walk(committed.records);
  assert.deepEqual(strings.filter(s => REFERENCE_UNSAFE.test(s)), []);
});

test('for every style on the real shelf, "Show all N" counts what the tab then lists: its distinct ids, each once', () => {
  const records = parseReferences(committed);
  for (const style of buildShelf(studioDir).styles as unknown as ShelfCard[]) {
    const listed = listedBy(records, style);
    const opened = searchReferences(listed, ''); // "Show all" clears the search text
    assert.equal(opened.length, listed.length, style.id);
    assert.equal(listed.length, new Set(style.references?.pins ?? []).size, style.id);
    assert.equal(new Set(listed.map(r => r.id)).size, listed.length, style.id);
  }
});

test('every pins id on the real shelf is a record in references.json', () => {
  const ids = new Set(committed.records.map(r => r.id));
  const pins = buildShelf(studioDir).styles.flatMap(s => (s.references as ShelfCard['references'])?.pins ?? []);
  assert.ok(pins.length > 0);
  assert.deepEqual(pins.filter(pin => !ids.has(pin)), []);
});

/* ---------- The person's study folder ---------- */

/** A folder handle over a plain tree: a folder is an object, a file its text. */
type Tree = { [name: string]: Tree | string };
const folder = (name: string, tree: Tree): FileSystemDirectoryHandle =>
  ({
    name,
    getDirectoryHandle: async (child: string) => {
      const inner = tree[child];
      if (typeof inner !== 'object') throw new DOMException('not found', 'NotFoundError');
      return folder(child, inner);
    },
    getFileHandle: async (child: string) => {
      const text = tree[child];
      if (typeof text !== 'string') throw new DOMException('not found', 'NotFoundError');
      return { getFile: async () => new File([text], child) };
    },
  }) as unknown as FileSystemDirectoryHandle;

test('readStudyFolder: notes and sheets read; one missing is said; neither refuses the folder', async () => {
  const notesText = JSON.stringify([{ id: 'aa11', group: 'g', what: 'Words rise' }]);
  const both = await readStudyFolder(folder('study', { notes: { 'all.json': notesText }, sheets: { g: { 'aa11.jpg': 'jpg' } } }));
  assert.ok(both.ok && both.sheets && both.line === null && both.notes?.get('g/aa11')?.what === 'Words rise');
  const noSheets = await readStudyFolder(folder('study', { notes: { 'all.json': notesText } }));
  assert.ok(noSheets.ok && !noSheets.sheets && /no sheets folder/.test(noSheets.line ?? ''));
  const noNotes = await readStudyFolder(folder('study', { sheets: {} }));
  assert.ok(noNotes.ok && noNotes.notes === null && /no notes\/all\.json/.test(noNotes.line ?? ''));
  const badNotes = await readStudyFolder(folder('study', { notes: { 'all.json': '{not json' }, sheets: {} }));
  assert.ok(badNotes.ok && badNotes.notes === null && /couldn't be read/.test(badNotes.line ?? ''));
  const neither = await readStudyFolder(folder('Downloads', { other: {} }));
  assert.ok(!neither.ok && /no notes\/all\.json and no sheets folder/.test(neither.line));
});

test('sheetOf: the record’s sheet as a picture, null when it is missing', async () => {
  const dir = folder('study', { sheets: { g: { 'aa11.jpg': 'jpg' } } });
  const sheet = await sheetOf(dir, ref('aa11', { group: 'g' }));
  assert.equal(sheet?.type, 'image/jpeg');
  assert.equal(await sheetOf(dir, ref('bb22', { group: 'g' })), null);
});
