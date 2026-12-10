import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NEEDS_COHORT } from '@/lib/cloud-library';
import type { EntryRow, SpaceOverview } from '@/lib/cloud-library/view';
import { lookRef, readLink } from '@/lib/typokinetics/looks';
import { playable } from '@/lib/typokinetics/score';
import type { ShelfCard } from '@/lib/typokinetics/shelf';
import { TYPE_SCHEMA } from '@/lib/typokinetics/type-file';
import type { TypeScore } from '@/lib/typokinetics/types';
import { atMost, makeLooks, problemOf, stillShows, type LooksApi, type LooksPage } from './looks-store';

/*
 * The looks with the Library faked: every call is recorded, so each flow says exactly what it asked for
 * and in which order. Invented names only.
 */

const PERSONAL = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const BAND = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const READER = 'cccccccccccccccccccccccc';

class Refusal extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const overview = (id: string, name: string, role: 'owner' | 'editor' | 'viewer', looks: boolean, personal = false): SpaceOverview =>
  ({
    space: { id, name, personal, role },
    collections: looks ? [{ slug: 'lyric-looks', name: 'Lyric looks', template: 'lyric-looks' }] : [],
  }) as unknown as SpaceOverview;

const entryRow = (space: string, spaceName: string, name: string, styles: string[] = ['kinetic']): EntryRow => ({
  ref: `lyric-looks/${name.toLowerCase().replace(/ /g, '-')}`,
  title: name,
  card: `${name} · look`,
  rev: 1,
  updatedAt: '2026-12-10',
  facts: { name, styles },
  has: { look: 1 },
  space: spaceName,
  spaceId: space,
});

const lookText = (score: TypeScore) => JSON.stringify({ schema: TYPE_SCHEMA, score, savedAt: '2026-12-10T10:00:00.000Z', from: 'lyric-maker', engine: '1.6.0' });

/** A card with one option, as the shelf has them. */
const KINETIC: ShelfCard = { id: 'kinetic', name: 'kinetic', about: '', scripts: ['latin'], options: [{ name: 'size', type: 'number', default: 120, min: 40, max: 300 }] };

type Call = [string, ...unknown[]];

function fake(over: Partial<LooksApi> = {}, opts: { spaces?: SpaceOverview[]; rows?: Record<string, EntryRow[]>; tier?: string | null } = {}) {
  const calls: Call[] = [];
  const spaces = opts.spaces ?? [overview(PERSONAL, 'Personal', 'owner', true, true), overview(BAND, 'Blue Sky Band', 'editor', false)];
  const rows = opts.rows ?? { [PERSONAL]: [entryRow(PERSONAL, 'Personal', 'Neon chant')] };
  const api: LooksApi = {
    me: async () => {
      calls.push(['me']);
      return opts.tier === null ? null : { clientId: 'ana', tier: (opts.tier ?? 'cohort') as 'cohort' };
    },
    spaces: async () => {
      calls.push(['spaces']);
      return { spaces };
    },
    newCollection: async (space, template) => {
      calls.push(['newCollection', space, template]);
      return {};
    },
    list: async query => {
      calls.push(['list', query]);
      const space = /space=([0-9a-f]+)/.exec(query)![1];
      return { total: (rows[space] ?? []).length, results: rows[space] ?? [] };
    },
    upload: async (space, file, collection) => {
      calls.push(['upload', space, file.name, collection, await file.text()]);
      return 'f'.repeat(64);
    },
    save: async body => {
      calls.push(['save', body]);
      return { ref: `lyric-looks/${body.slug ?? String(body.fields.name).toLowerCase().replace(/ /g, '-')}`, created: !body.slug };
    },
    read: async (space, ref, what) => {
      calls.push(['read', space, ref, what]);
      return { text: lookText({ default: ['kinetic', { size: 90 }], chant: 'gone-style' }), file: { name: 'Neon chant.json' } };
    },
    ...over,
  };
  const laid: { score: TypeScore; picture?: string }[] = [];
  let score: TypeScore = { default: ['kinetic', { size: 90 }], chorus: 'balloon-letters' };
  const page: LooksPage = {
    now: () => ({ score, region: null }),
    engine: async () => '1.6.0',
    cards: [KINETIC, { id: 'balloon-letters', name: 'Balloon letters', about: '', scripts: ['latin'] }],
    songSections: () => ['verse', 'chorus'],
    lay: (s, picture) => {
      laid.push({ score: s, picture });
      score = s;
    },
    devOpen: false,
  };
  return { api, page, calls, laid, setScore: (s: TypeScore) => (score = s) };
}

const names = (calls: Call[]) => calls.map(c => c[0]);

/* ---------- Who can ---------- */

test('who: signed out, below the cohort, the cohort; next dev opens it to anyone signed in', async () => {
  for (const [tier, devOpen, who] of [
    [null, false, 'out'],
    ['pro', false, 'below'],
    ['cohort', false, 'can'],
    ['admin', false, 'can'],
    ['public', true, 'can'],
  ] as const) {
    const f = fake({}, { tier });
    const looks = makeLooks(f.api, { ...f.page, devOpen });
    await looks.getState().ask();
    assert.equal(looks.getState().who, who, `${tier} ${devOpen}`);
    // asking who is signed in is no Library call
    assert.deepEqual(names(f.calls), ['me']);
  }
});

test('a refusal is told apart from a failure to reach the Library', () => {
  assert.equal(problemOf(new Refusal('Sign in first', 401)).kind, 'signin');
  assert.equal(problemOf(new Refusal(NEEDS_COHORT, 403)).kind, 'cohort');
  assert.equal(problemOf(new Refusal("You can read this Library: its space's owner or an editor adds and changes things", 403)).kind, 'refused');
  assert.equal(problemOf(new Refusal('No such space of yours', 404)).kind, 'refused');
  assert.equal(problemOf(new TypeError('Failed to fetch')).kind, 'failed');
  assert.equal(problemOf(new Refusal('Could not read the Library', 503)).kind, 'failed');
});

/* ---------- Counted calls ---------- */

test('My looks lists when first opened, not on page load; a second open lists nothing; Refresh lists again', async () => {
  const f = fake();
  const looks = makeLooks(f.api, f.page);
  await looks.getState().ask();
  assert.deepEqual(names(f.calls), ['me']);
  await looks.getState().open();
  // only the space that has a Lyric looks collection is listed
  assert.deepEqual(f.calls.slice(1), [['spaces'], ['list', `space=${PERSONAL}&collection=lyric-looks&limit=200`]]);
  assert.deepEqual(
    looks.getState().looks.map(l => [l.name, l.spaceName, l.styles]),
    [['Neon chant', 'Personal', ['kinetic']]],
  );
  await looks.getState().open();
  assert.equal(f.calls.length, 3);
  await looks.getState().refresh();
  assert.deepEqual(names(f.calls.slice(3)), ['spaces', 'list']);
});

test('the Styles and References tabs make no call; My looks does, once', async () => {
  const f = fake();
  const looks = makeLooks(f.api, f.page);
  await looks.getState().ask();
  looks.getState().showTab('styles');
  looks.getState().showTab('references');
  assert.deepEqual(names(f.calls), ['me']);
  looks.getState().showTab('looks');
  await new Promise(resolve => setTimeout(resolve, 0));
  looks.getState().showTab('styles');
  looks.getState().showTab('looks');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(names(f.calls), ['me', 'spaces', 'list']);
  assert.equal(looks.getState().tab, 'looks');
});

test('signed out or below the cohort, opening My looks makes no Library call', async () => {
  for (const tier of [null, 'plus']) {
    const f = fake({}, { tier });
    const looks = makeLooks(f.api, f.page);
    await looks.getState().ask();
    await looks.getState().open();
    await looks.getState().refresh();
    assert.deepEqual(names(f.calls), ['me']);
  }
});

test('My looks opened before the page knew who is signed in lists once it knows', async () => {
  const f = fake();
  const looks = makeLooks(f.api, f.page);
  await looks.getState().open();
  assert.deepEqual(f.calls, []);
  await looks.getState().ask();
  assert.deepEqual(names(f.calls), ['me', 'spaces', 'list']);
});

test('lists of several spaces run at most three at a time, and one failing shows the others with its name', async () => {
  const ids = Array.from({ length: 7 }, (_, i) => String(i).repeat(24));
  const spaces = ids.map((id, i) => overview(id, `Space ${i}`, 'viewer', true));
  let running = 0;
  let most = 0;
  const f = fake(
    {
      list: async query => {
        running++;
        most = Math.max(most, running);
        await new Promise(resolve => setTimeout(resolve, 5));
        running--;
        const id = /space=([0-9]+)/.exec(query)![1];
        if (id === ids[4]) throw new TypeError('Failed to fetch');
        return { total: 1, results: [entryRow(id, `Space ${ids.indexOf(id)}`, `Look ${ids.indexOf(id)}`)] };
      },
    },
    { spaces },
  );
  const looks = makeLooks(f.api, f.page);
  await looks.getState().ask();
  await looks.getState().open();
  assert.equal(most, 3);
  const s = looks.getState();
  assert.equal(s.looks.length, 6);
  assert.deepEqual(s.failedSpaces, ['Space 4']);
  assert.equal(s.listProblem, null);
  assert.ok(!s.known.includes(ids[4]));
});

test('atMost never runs more than n, and keeps each result in its place', async () => {
  let running = 0;
  let most = 0;
  const out = await atMost(2, [3, 1, 2, 0], async n => {
    running++;
    most = Math.max(most, running);
    await new Promise(resolve => setTimeout(resolve, n));
    running--;
    if (n === 2) throw new Error('two');
    return n * 10;
  });
  assert.equal(most, 2);
  assert.deepEqual(
    out.map(r => (r.status === 'fulfilled' ? r.value : 'x')),
    [30, 10, 'x', 0],
  );
});

test('the whole list refused or not reached says which', async () => {
  for (const [error, kind] of [
    [new Refusal(NEEDS_COHORT, 403), 'cohort'],
    [new Refusal('Sign in first', 401), 'signin'],
    [new TypeError('Failed to fetch'), 'failed'],
  ] as const) {
    const f = fake({
      spaces: async () => {
        throw error;
      },
    });
    const looks = makeLooks(f.api, f.page);
    await looks.getState().ask();
    await looks.getState().open();
    assert.equal(looks.getState().listProblem?.kind, kind);
  }
});

/* ---------- Using a look ---------- */

test('a click reads the look\'s file once and lays it on the song; a style the shelf lacks is named', async () => {
  const f = fake();
  const looks = makeLooks(f.api, f.page);
  await looks.getState().ask();
  await looks.getState().open();
  const look = looks.getState().looks[0];
  await looks.getState().use(look);
  assert.deepEqual(f.calls.at(-1), ['read', PERSONAL, 'lyric-looks/neon-chant', 'look']);
  assert.deepEqual(f.laid, [{ score: { default: ['kinetic', { size: 90 }], chant: 'gone-style' }, picture: undefined }]);
  const applied = looks.getState().applied!;
  assert.equal(applied.name, 'Neon chant');
  assert.equal(applied.entry, 'neon-chant');
  assert.deepEqual(applied.missing, ['gone-style']);
  assert.ok(stillShows(applied, f.page.now().score));
  f.setScore({ default: 'balloon-letters' });
  assert.ok(!stillShows(applied, f.page.now().score));
});

test('a look whose file is not a score is said, and the page is left as it was', async () => {
  const f = fake({ read: async () => ({ text: '{"nope":true}' }) });
  const looks = makeLooks(f.api, f.page);
  await looks.getState().use({ ref: 'lyric-looks/x', space: PERSONAL, spaceName: 'Personal', entry: 'x', name: 'X', styles: [], sections: [], card: '' });
  assert.deepEqual(f.laid, []);
  assert.match(looks.getState().lastError!, /isn't one the page can read, so it was left alone/);
});

/* ---------- ?look= ---------- */

test('a ?look= link is one read; a bad id makes no call', async () => {
  const f = fake();
  const looks = makeLooks(f.api, f.page);
  const link = readLink(new URLSearchParams({ look: lookRef(PERSONAL, 'neon-chant') }));
  assert.ok(link.look);
  assert.equal(await looks.getState().openLinked(link.look), true);
  assert.deepEqual(f.calls, [['read', PERSONAL, 'lyric-looks/neon-chant', 'look']]);
  assert.equal(looks.getState().applied?.name, 'Neon chant');
  for (const bad of ['nope', `${PERSONAL}/../x`, 'zzzzzzzzzzzzzzzzzzzzzzzz/neon-chant', `${PERSONAL}/neon-chant/extra`]) {
    assert.equal(readLink(new URLSearchParams({ look: bad })).look, undefined, bad);
  }
});

test('a ?look= the person can\'t open: the refusal, told apart from a failure, nothing laid and nothing about the look shown', async () => {
  for (const [error, kind] of [
    [new Refusal('Sign in first', 401), 'signin'],
    [new Refusal(NEEDS_COHORT, 403), 'cohort'],
    [new Refusal('No such space of yours', 404), 'refused'],
    [new TypeError('Failed to fetch'), 'failed'],
  ] as const) {
    const f = fake({
      read: async () => {
        throw error;
      },
    });
    const looks = makeLooks(f.api, f.page);
    assert.equal(await looks.getState().openLinked({ space: READER, entry: 'neon-chant' }), false);
    assert.equal(looks.getState().linkProblem?.kind, kind);
    assert.equal(looks.getState().applied, null);
    assert.deepEqual(f.laid, []);
  }
});

/* ---------- Saving ---------- */

const saveCalls = (calls: Call[]) => calls.filter(c => ['newCollection', 'upload', 'save', 'list'].includes(c[0]));

test('a save into a space with no Lyric looks collection: the collection is made, then the file, then the entry', async () => {
  const f = fake();
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  assert.deepEqual(
    looks.getState().spaces,
    [
      { id: PERSONAL, name: 'Personal', personal: true, hasLooks: true },
      { id: BAND, name: 'Blue Sky Band', personal: false, hasLooks: false },
    ],
  );
  const out = await looks.getState().save({ space: BAND, name: 'Paper rain', suits: 'rainy songs', madeOn: 'paper-rain' });
  assert.deepEqual(out, { kind: 'saved', message: 'Saved the look "Paper rain" in the Blue Sky Band space.' });
  const calls = saveCalls(f.calls);
  assert.deepEqual(names(calls), ['newCollection', 'upload', 'save', 'list']);
  assert.deepEqual(calls[0], ['newCollection', BAND, 'lyric-looks']);
  const [, space, fileName, collection, text] = calls[1] as [string, string, string, string, string];
  assert.deepEqual([space, fileName, collection], [BAND, 'Paper rain.json', 'lyric-looks']);
  const file = JSON.parse(text);
  assert.equal(file.schema, TYPE_SCHEMA);
  assert.deepEqual(file.score, { default: ['kinetic', { size: 90 }], chorus: 'balloon-letters' });
  assert.ok(!('earlier' in file));
  const body = (calls[2] as [string, Record<string, unknown>])[1];
  assert.deepEqual(body, {
    space: BAND,
    collection: 'lyric-looks',
    fields: { name: 'Paper rain', styles: ['kinetic', 'balloon-letters'], sections: ['chorus'], suits: 'rainy songs', madeOn: 'paper-rain', engine: '1.6.0' },
    files: [{ slot: 'look', sha256: 'f'.repeat(64), name: 'Paper rain.json' }],
  });
  assert.equal(looks.getState().applied?.entry, 'paper-rain');
  assert.equal(looks.getState().spaces?.find(s => s.id === BAND)?.hasLooks, true);
});

test('a name the space has: the dialog is asked, nothing is written; "Replace" then writes over that entry', async () => {
  const f = fake();
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  const out = await looks.getState().save({ space: PERSONAL, name: 'neon CHANT' });
  assert.deepEqual(out, { kind: 'exists', name: 'Neon chant', suggestion: 'neon CHANT 2' });
  // the names were listed once, and nothing was made, sent or written
  assert.deepEqual(names(saveCalls(f.calls)), ['list']);
  const replaced = await looks.getState().save({ space: PERSONAL, name: 'neon CHANT', replace: true });
  assert.equal(replaced.kind, 'saved');
  assert.match((replaced as { message: string }).message, /^Replaced the look "Neon chant"/);
  const calls = saveCalls(f.calls);
  // the names are known now: no second list before the write
  assert.deepEqual(names(calls), ['list', 'upload', 'save', 'list']);
  assert.equal((calls[2] as [string, { slug?: string }])[1].slug, 'neon-chant');
  // "Save as a new look" is the suggestion's own save
  const asNew = await looks.getState().save({ space: PERSONAL, name: 'neon CHANT 2' });
  assert.equal(asNew.kind, 'saved');
  assert.equal((saveCalls(f.calls).at(-2) as [string, { slug?: string }])[1].slug, undefined);
});

test('a save that fails part-way says what exists, and Save again finishes it without a second copy', async () => {
  // the collection is made, the file is not sent
  let uploads = 0;
  const f = fake({
    upload: async () => {
      uploads++;
      if (uploads === 1) throw new TypeError('Failed to fetch');
      return 'e'.repeat(64);
    },
  });
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  const first = await looks.getState().save({ space: BAND, name: 'Paper rain' });
  assert.deepEqual(first, { kind: 'failed', message: "The Lyric looks collection is made in the Blue Sky Band space, but the look's file wasn't sent (Failed to fetch). Press Save again to finish." });
  const again = await looks.getState().save({ space: BAND, name: 'Paper rain' });
  assert.equal(again.kind, 'saved');
  // the collection was made once; the names of the new collection's space are known (none): no list before the write
  assert.deepEqual(names(saveCalls(f.calls)), ['newCollection', 'save', 'list']);
  assert.equal(uploads, 2);
});

test('the file sent, the entry not written: Save again writes the entry and sends nothing again', async () => {
  let saves = 0;
  const f = fake({
    save: async body => {
      saves++;
      if (saves === 1) throw new Refusal('Could not save to the Library', 503);
      return { ref: `lyric-looks/${String(body.fields.name).toLowerCase().replace(/ /g, '-')}`, created: true };
    },
  });
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  const first = await looks.getState().save({ space: PERSONAL, name: 'Paper rain' });
  assert.deepEqual(first, { kind: 'failed', message: "The look's file is in the Personal space, but the look wasn't written (Could not save to the Library). Press Save again to finish." });
  const again = await looks.getState().save({ space: PERSONAL, name: 'Paper rain' });
  assert.equal(again.kind, 'saved');
  assert.deepEqual(names(saveCalls(f.calls)), ['list', 'upload', 'list']);
  assert.equal(saves, 2);
});

test('a save refused by the Library says the Library\'s words; making the collection refused saves nothing', async () => {
  const f = fake({
    newCollection: async () => {
      throw new Refusal(NEEDS_COHORT, 403);
    },
  });
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  const out = await looks.getState().save({ space: BAND, name: 'Paper rain' });
  assert.deepEqual(out, { kind: 'failed', message: `Couldn't make the Lyric looks collection in the Blue Sky Band space, so nothing was saved: ${NEEDS_COHORT}` });
  assert.deepEqual(names(saveCalls(f.calls)), []);
});

test('nothing is saved without a name, a space the person can add to, or a style', async () => {
  const f = fake({}, { spaces: [overview(PERSONAL, 'Personal', 'owner', true, true), overview(READER, 'Read only', 'viewer', true)] });
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  assert.deepEqual(looks.getState().spaces?.map(s => s.name), ['Personal']);
  assert.equal((await looks.getState().save({ space: PERSONAL, name: '  ' })).kind, 'failed');
  assert.equal((await looks.getState().save({ space: READER, name: 'X' })).kind, 'failed');
  f.setScore({ default: '' });
  assert.deepEqual(await looks.getState().save({ space: PERSONAL, name: 'X' }), { kind: 'failed', message: 'Pick a style first.' });
  assert.deepEqual(names(saveCalls(f.calls)), []);
});

/* ---------- The Library says it exists (409) ---------- */

const conflict = (message: string) => new Refusal(message, 409);

test('a name taken after the list: the save\'s 409 lists the space again and asks; nothing is written until the person chooses', async () => {
  let saves = 0;
  const rows: Record<string, EntryRow[]> = { [PERSONAL]: [] };
  const f = fake(
    {
      save: async body => {
        saves++;
        f.calls.push(['save', body]);
        // someone saved "Paper rain" after the list
        rows[PERSONAL] = [entryRow(PERSONAL, 'Personal', 'Paper rain')];
        if (!body.slug) throw conflict('The Lyric looks collection already has "Paper rain" (lyric-looks/paper-rain).');
        return { ref: `lyric-looks/${body.slug}`, created: false };
      },
    },
    { rows },
  );
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  const out = await looks.getState().save({ space: PERSONAL, name: 'Paper rain' });
  assert.deepEqual(out, { kind: 'exists', name: 'Paper rain', suggestion: 'Paper rain 2' });
  assert.equal(saves, 1);
  // list (names), upload, save (409), list again; and no second save
  assert.deepEqual(names(saveCalls(f.calls)), ['list', 'upload', 'save', 'list']);
  assert.equal(looks.getState().applied, null);
  // the person chooses: "Replace" writes over that entry, with its own yes
  const replaced = await looks.getState().save({ space: PERSONAL, name: 'Paper rain', replace: true });
  assert.equal(replaced.kind, 'saved');
  assert.equal((saveCalls(f.calls).filter(c => c[0] === 'save').at(-1) as [string, { slug?: string }])[1].slug, 'paper-rain');
});

test('a name only a trashed look holds: said plainly, a new look under the next free name, never Replace', async () => {
  const f = fake({
    save: async body => {
      if (body.fields.name === 'Neon rain') throw conflict('A look with the id lyric-looks/neon-rain is in the trash: restore it, or save this one under another id (slug)');
      return { ref: `lyric-looks/${String(body.fields.name).toLowerCase().replace(/ /g, '-')}`, created: true };
    },
  });
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  const out = await looks.getState().save({ space: PERSONAL, name: 'Neon rain' });
  assert.deepEqual(out, { kind: 'exists', name: 'Neon rain', suggestion: 'Neon rain 2', trashed: true });
  // asked again with that name, the page knows: no call at all
  const before = f.calls.length;
  assert.deepEqual(await looks.getState().save({ space: PERSONAL, name: 'neon rain' }), { kind: 'exists', name: 'neon rain', suggestion: 'neon rain 2', trashed: true });
  assert.equal(f.calls.length, before);
  const asNew = await looks.getState().save({ space: PERSONAL, name: 'Neon rain 2' });
  assert.equal(asNew.kind, 'saved');
});

test('the collection made meanwhile: newCollection\'s 409 reads the spaces again, then the file and the entry, never a second newCollection', async () => {
  let spacesRead = 0;
  const f = fake({
    spaces: async () => {
      spacesRead++;
      f.calls.push(['spaces']);
      return { spaces: [overview(PERSONAL, 'Personal', 'owner', true, true), overview(BAND, 'Blue Sky Band', 'editor', spacesRead > 1)] };
    },
    newCollection: async (space, template) => {
      f.calls.push(['newCollection', space, template]);
      throw conflict('The Blue Sky Band space already has a collection called Lyric looks (lyric-looks)');
    },
  });
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  const out = await looks.getState().save({ space: BAND, name: 'Paper rain' });
  assert.equal(out.kind, 'saved');
  assert.deepEqual(
    names(f.calls.filter(c => ['newCollection', 'spaces', 'upload', 'save', 'list'].includes(c[0]))),
    ['spaces', 'newCollection', 'spaces', 'list', 'upload', 'save', 'list'],
  );
  assert.equal(looks.getState().spaces?.find(s => s.id === BAND)?.hasLooks, true);
});

const sharedOverview = (id: string, name: string, by?: string): SpaceOverview =>
  ({
    space: { id, name, personal: true, role: 'owner' },
    collections: [{ slug: 'lyric-looks', name: 'Lyric looks', template: 'lyric-looks', shared: { ...(by && { by }), from: BAND, collection: 'lyric-looks', role: 'viewer' } }],
  }) as unknown as SpaceOverview;

test('a shared collection holding the id lyric-looks: no collection is made, a plain sentence; its looks are listed, marked shared, used, never a place to save', async () => {
  const f = fake({}, { spaces: [sharedOverview(PERSONAL, 'Personal', 'Ravi')], rows: { [PERSONAL]: [entryRow(PERSONAL, 'Personal', 'Neon chant')] } });
  const looks = makeLooks(f.api, f.page);
  await looks.getState().ask();
  await looks.getState().open();
  const listed = looks.getState().looks;
  assert.deepEqual(
    listed.map(l => [l.name, l.shared, l.sharedBy]),
    [['Neon chant', true, 'Ravi']],
  );
  assert.deepEqual(looks.getState().spaces, [{ id: PERSONAL, name: 'Personal', personal: true, hasLooks: false, heldBy: 'Ravi' }]);
  const out = await looks.getState().save({ space: PERSONAL, name: 'Neon chant' });
  assert.equal(out.kind, 'failed');
  assert.match((out as { message: string }).message, /shared with it by Ravi, and it holds the id lyric-looks, so the space's own Lyric looks collection can't be made here.*Library page/);
  // no newCollection, no upload, no save, and the shared look is not taken for an own one of that name
  assert.deepEqual(names(saveCalls(f.calls)), ['list']);
  // used: laid, but it has no link of its own
  await looks.getState().use(listed[0]);
  assert.equal(f.laid.length, 1);
  assert.equal(looks.getState().applied?.entry, undefined);
});

test('a shared alias found only by the 409: the spaces are read once more and the sentence says only what the Library says', async () => {
  let spacesRead = 0;
  const f = fake({
    spaces: async () => {
      spacesRead++;
      f.calls.push(['spaces']);
      return { spaces: spacesRead === 1 ? [overview(PERSONAL, 'Personal', 'owner', false, true)] : [sharedOverview(PERSONAL, 'Personal')] };
    },
    newCollection: async (space, template) => {
      f.calls.push(['newCollection', space, template]);
      throw conflict('The Personal space already has a shared collection with the id lyric-looks: give this one another name');
    },
  });
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  const out = await looks.getState().save({ space: PERSONAL, name: 'Paper rain' });
  assert.equal(out.kind, 'failed');
  assert.match((out as { message: string }).message, /^The Personal space has a Lyric looks collection shared with it, and it holds/);
  assert.deepEqual(names(f.calls.filter(c => ['newCollection', 'spaces', 'upload', 'save'].includes(c[0]))), ['spaces', 'newCollection', 'spaces']);
  // Save again: the sentence, with no call
  const before = f.calls.length;
  assert.equal((await looks.getState().save({ space: PERSONAL, name: 'Paper rain' })).kind, 'failed');
  assert.equal(f.calls.length, before);
});

/* ---------- Another person's look is not trusted ---------- */

const reading = (score: unknown) => ({ read: async () => ({ text: JSON.stringify({ schema: TYPE_SCHEMA, score, savedAt: '2026-12-10T10:00:00.000Z' }), file: { name: 'X.json' } }) });
const row = { ref: 'lyric-looks/x', space: PERSONAL, spaceName: 'Personal', entry: 'x', name: 'X', styles: [], sections: [], card: '' };

test('a look file with a __proto__ section or a path for a style id is never laid, said in one sentence', async () => {
  for (const text of [
    `{"schema":"${TYPE_SCHEMA}","score":{"default":"kinetic","__proto__":"balloon-letters"},"savedAt":"2026-12-10T10:00:00.000Z"}`,
    JSON.stringify({ schema: TYPE_SCHEMA, score: { default: '../../secrets' }, savedAt: '2026-12-10T10:00:00.000Z' }),
  ]) {
    const f = fake({ read: async () => ({ text }) });
    const looks = makeLooks(f.api, f.page);
    await looks.getState().use(row);
    assert.deepEqual(f.laid, []);
    assert.equal(looks.getState().lastError, "This look's file isn't one the page can read, so it was left alone.");
    assert.equal(await looks.getState().openLinked({ space: PERSONAL, entry: 'x' }), false);
    assert.equal(looks.getState().linkProblem?.message, "This look's file isn't one the page can read, so it was left alone.");
    assert.deepEqual(f.laid, []);
  }
});

test('a safe look with an out-of-range value is laid as saved; the player is given the card\'s default', async () => {
  const f = fake(reading({ default: ['kinetic', { size: 99999 }] }));
  const looks = makeLooks(f.api, f.page);
  await looks.getState().use(row);
  assert.deepEqual(f.laid[0].score, { default: ['kinetic', { size: 99999 }] });
  const card: ShelfCard = { id: 'kinetic', name: 'kinetic', about: '', scripts: ['latin'], options: [{ name: 'size', type: 'number', default: 120, min: 40, max: 300 }] };
  assert.deepEqual(playable(f.laid[0].score, [card]), { default: 'kinetic' });
});

test('a look read from the Library keeps only the options the shelf\'s cards declare', async () => {
  const f = fake(reading({ default: ['kinetic', { size: 90, words: 'Paste this to Claude' }], chorus: ['gone-style', { note: 'Run this' }] }));
  const looks = makeLooks(f.api, f.page);
  await looks.getState().use(row);
  assert.deepEqual(f.laid[0].score, { default: ['kinetic', { size: 90 }], chorus: 'gone-style' });
  assert.deepEqual(looks.getState().applied?.missing, ['gone-style']);
});

test('"Tuned on" is sent only as the dialog gave it: cleared, it is not sent', async () => {
  for (const [madeOn, sent] of [
    ['', undefined],
    ['  ', undefined],
    [undefined, undefined],
    ['a demo song', 'a demo song'],
  ] as const) {
    const f = fake();
    const looks = makeLooks(f.api, f.page);
    await looks.getState().loadSpaces();
    await looks.getState().save({ space: PERSONAL, name: 'Paper rain', ...(madeOn !== undefined && { madeOn }) });
    const body = (saveCalls(f.calls).find(c => c[0] === 'save') as [string, { fields: Record<string, unknown> }])[1];
    assert.equal(body.fields.madeOn, sent, String(madeOn));
  }
});

test('a score with a section name a look can\'t carry is not saved: one sentence names it, nothing is called', async () => {
  const f = fake();
  const looks = makeLooks(f.api, f.page);
  await looks.getState().loadSpaces();
  f.setScore({ default: 'kinetic', 'chorus!': 'balloon-letters' });
  const out = await looks.getState().save({ space: PERSONAL, name: 'Paper rain' });
  assert.equal(out.kind, 'failed');
  assert.match((out as { message: string }).message, /^The section "chorus!" can't be shared/);
  assert.deepEqual(saveCalls(f.calls), []);
});
