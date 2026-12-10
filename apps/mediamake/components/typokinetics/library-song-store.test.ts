import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NEEDS_COHORT } from '@/lib/cloud-library';
import type { EntryRow, SpaceOverview } from '@/lib/cloud-library/view';
import { LINKS_OLD, makeLibrarySong, NO_SOUND, NO_TRANSCRIPT, SEARCH_PAUSE, SIGN_IN_AGAIN, TOO_LARGE, type LibrarySong, type SongApi, type SongPage } from './library-song-store';

/*
 * The song dialog with the Library faked: every call is recorded, so each flow says exactly how many of
 * the Library's counted reads it made. Invented songs and lines only.
 */

const PERSONAL = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const BAND = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const EMPTY = 'cccccccccccccccccccccccc';

class Refusal extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const overview = (id: string, name: string, templates: string[]): SpaceOverview =>
  ({
    space: { id, name, personal: id === PERSONAL, role: 'owner' },
    collections: templates.map(template => ({ slug: template, name: template, template })),
  }) as unknown as SpaceOverview;

const song = (title: string, has: Record<string, number> = { master: 1, transcript: 1, artwork: 1 }, facts: Record<string, string> = { artist: 'Blue Sky Band', duration: '2:10' }): EntryRow => ({
  ref: `songs/${title.toLowerCase().replace(/ /g, '-')}`,
  title,
  card: `${title} · song`,
  rev: 1,
  updatedAt: '2026-12-10',
  facts: { ...facts, lyrics: 'never shown' },
  has,
});

/** Scribe's shape, as the read cut by time gives it: a list with spacing entries. */
const words = JSON.stringify([
  { text: 'under', start: 1, end: 1.4, type: 'word' },
  { text: ' ', start: 1.4, end: 1.5, type: 'spacing' },
  { text: 'the', start: 1.5, end: 1.7, type: 'word' },
  { text: ' ', start: 1.7, end: 3, type: 'spacing' },
  { text: 'blue', start: 3, end: 3.4, type: 'word' },
  { text: 'sky', start: 3.5, end: 4, type: 'word' },
]);

type Call = [string, ...unknown[]];

function fake(over: Partial<SongApi> = {}, opts: { spaces?: SpaceOverview[]; rows?: Record<string, EntryRow[]>; length?: (url: string) => Promise<number> } = {}) {
  const calls: Call[] = [];
  let linkN = 0;
  const spaces = opts.spaces ?? [overview(PERSONAL, 'Personal', ['songs', 'lyric-looks']), overview(BAND, 'Blue Sky Band', ['songs']), overview(EMPTY, 'Sketches', ['moodboard'])];
  const rows = opts.rows ?? { [PERSONAL]: [song('Paper Lanterns'), song('Quiet Harbour', { transcript: 1 })], [BAND]: [song('Open Road')] };
  const api: SongApi = {
    spaces: async () => {
      calls.push(['spaces']);
      return { spaces };
    },
    list: async query => {
      calls.push(['list', query]);
      const params = new URLSearchParams(query);
      const q = (params.get('q') ?? '').toLowerCase();
      return { total: 0, results: (rows[params.get('space')!] ?? []).filter(r => r.title.toLowerCase().includes(q)) };
    },
    read: async (space, ref, what, from) => {
      calls.push(['read', space, ref, what, from]);
      return { text: words };
    },
    links: async (space, ref, slots) => {
      calls.push(['links', space, ref, slots]);
      linkN++;
      return { files: slots.split(',').map(slot => ({ slot, url: `https://storage.invalid/${slot}?sig=${linkN}` })) };
    },
    ...over,
  };
  let clock = 1_000_000;
  const timers: { at: number; fn: () => void }[] = [];
  const landed: LibrarySong[] = [];
  const resounded: unknown[] = [];
  let onPage: { space: string; ref: string } | null = null;
  /** picks the page started (any kind): a Library pick lands only when none started since it began */
  let started = 0;
  const page: SongPage = {
    picksStarted: () => started,
    land: async s => {
      started++;
      landed.push(s);
      onPage = { space: s.space, ref: s.ref };
    },
    resound: (at, links) => resounded.push({ at, links }),
    onPage: () => onPage,
    soundLength: opts.length ?? (async () => 130),
    now: () => clock,
    after: (ms, fn) => {
      const timer = { at: clock + ms, fn };
      timers.push(timer);
      return () => timers.splice(timers.indexOf(timer), 1);
    },
  };
  const store = makeLibrarySong(api, page);
  const tick = async (ms: number) => {
    clock += ms;
    for (const t of timers.filter(t => t.at <= clock)) {
      timers.splice(timers.indexOf(t), 1);
      t.fn();
    }
    await settle();
  };
  const count = (name: string) => calls.filter(c => c[0] === name).length;
  return {
    store,
    calls,
    count,
    landed,
    resounded,
    tick,
    setPage: (at: typeof onPage) => (onPage = at),
    addTime: (ms: number) => (clock += ms),
    /** the person picks a project, a file or the sample lines on the page */
    pagePick: () => {
      started++;
      onPage = null;
    },
  };
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

async function opened(f: ReturnType<typeof fake>) {
  f.store.getState().setOpen(true);
  await settle();
  await settle();
}

const titles = (f: ReturnType<typeof fake>) => f.store.getState().groups?.map(g => [g.spaceName, g.rows.map(r => r.title)]);

test('nothing is asked of the Library until the dialog opens; opening is one spaces read and one list a song collection', async () => {
  const f = fake();
  assert.equal(f.calls.length, 0);
  await opened(f);
  assert.deepEqual(f.calls.map(c => c[0]), ['spaces', 'list', 'list']);
  // only the song collections, each for the songs that have a transcript
  const queries = f.calls.filter(c => c[0] === 'list').map(c => Object.fromEntries(new URLSearchParams(c[1] as string)));
  assert.deepEqual(queries.map(q => [q.space, q.collection, q.has]), [[PERSONAL, 'songs', 'transcript'], [BAND, 'songs', 'transcript']]);
  assert.deepEqual(titles(f), [['Personal', ['Paper Lanterns', 'Quiet Harbour']], ['Blue Sky Band', ['Open Road']]]);
  // a row is the name and its artist and length, nothing else of the entry
  assert.deepEqual(f.store.getState().groups![0].rows[0], { space: PERSONAL, ref: 'songs/paper-lanterns', title: 'Paper Lanterns', line: 'Blue Sky Band · 2:10', sound: true, picture: true });
});

test('a space whose list fails says so on its own line; the others still list', async () => {
  const f = fake({
    list: async query => {
      if (query.includes(BAND)) throw new Error('timed out');
      return { total: 1, results: [song('Paper Lanterns')] };
    },
  });
  await opened(f);
  const [mine, band] = f.store.getState().groups!;
  assert.deepEqual(mine.rows.map(r => r.title), ['Paper Lanterns']);
  assert.equal(mine.problem, null);
  assert.deepEqual(band.rows, []);
  assert.match(band.problem!, /Couldn't list the songs of Blue Sky Band: timed out/);
  assert.equal(f.store.getState().problem, null);
});

test('no space with a song collection: an empty list, and no list asked', async () => {
  const f = fake({}, { spaces: [overview(EMPTY, 'Sketches', ['moodboard'])] });
  await opened(f);
  assert.deepEqual(f.calls.map(c => c[0]), ['spaces']);
  assert.deepEqual(f.store.getState().groups, []);
});

test('typing searches after a 300 ms pause, from 2 letters; a search made before in this opening is not asked again', async () => {
  const f = fake();
  await opened(f);
  const lists = () => f.count('list');
  assert.equal(lists(), 2);

  f.store.getState().type('o');
  await f.tick(SEARCH_PAUSE * 2);
  assert.equal(lists(), 2, 'one letter is no search');

  f.store.getState().type('op');
  f.store.getState().type('ope');
  await f.tick(SEARCH_PAUSE - 1);
  assert.equal(lists(), 2, 'still typing');
  f.store.getState().type('open');
  await f.tick(SEARCH_PAUSE);
  assert.equal(lists(), 4, 'one search, for the last words, in each collection');
  assert.deepEqual(new URLSearchParams(f.calls.at(-1)![1] as string).get('q'), 'open');
  assert.deepEqual(titles(f), [['Personal', []], ['Blue Sky Band', ['Open Road']]]);

  // back to what was shown before: no call, at once
  f.store.getState().type('');
  await settle();
  assert.equal(lists(), 4);
  assert.deepEqual(titles(f)![0][1], ['Paper Lanterns', 'Quiet Harbour']);
  f.store.getState().type('open');
  await settle();
  assert.equal(lists(), 4);
  assert.equal(f.store.getState().shown, 'open');

  // a new opening asks again
  f.store.getState().setOpen(false);
  await opened(f);
  assert.equal(f.count('spaces'), 2);
  assert.equal(lists(), 6);
});

test('picking a song: one read of its transcript and one call for its links; it lands with its name, lines, sound and picture', async () => {
  const f = fake();
  await opened(f);
  const before = f.calls.length;
  await f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  assert.deepEqual(f.calls.slice(before), [
    ['read', PERSONAL, 'songs/paper-lanterns', 'transcript', 0],
    ['links', PERSONAL, 'songs/paper-lanterns', 'master,artwork'],
  ]);
  assert.equal(f.landed.length, 1);
  const landed = f.landed[0];
  assert.equal(landed.title, 'Paper Lanterns');
  assert.deepEqual(landed.lines.map(l => l.text), ['under the', 'blue sky']);
  assert.equal(landed.duration, 130);
  assert.equal(landed.sound, 'https://storage.invalid/master?sig=1');
  assert.equal(landed.picture, 'https://storage.invalid/artwork?sig=1');
  assert.equal(landed.soundNote, undefined);
  const s = f.store.getState();
  assert.equal(s.open, false);
  assert.deepEqual(s.picked, { space: PERSONAL, ref: 'songs/paper-lanterns', title: 'Paper Lanterns', sound: true, picture: true });
  // the signed links never sit in the dialog's state
  assert.doesNotMatch(JSON.stringify(s), /storage\.invalid|sig=/);
});

test('a song with no master and no artwork: one read and no links call; it plays silent on the plain backdrop', async () => {
  const f = fake();
  await opened(f);
  const before = f.calls.length;
  await f.store.getState().pick(f.store.getState().groups![0].rows[1]);
  assert.deepEqual(f.calls.slice(before).map(c => c[0]), ['read']);
  assert.equal(f.landed[0].sound, null);
  assert.equal(f.landed[0].picture, null);
  assert.equal(f.landed[0].duration, 6);
  assert.equal(f.store.getState().soundProblem, null);
});

test('a transcript that is not one, too large or missing: one plain sentence, nothing laid, no links asked', async () => {
  for (const [read, said] of [
    [async () => ({ text: '{"words": [{"text": "a"' }), /isn.t one the page can read/],
    [async () => ({ text: JSON.stringify({ segments: [] }) }), /isn.t one the page can read/],
    [async () => ({ text: '[]' }), /has no words/],
    [async () => ({ text: ' '.repeat(5_000_001) }), /too large/],
    [async () => Promise.reject(new Refusal('Paper Lanterns has no "transcript". Fields: title', 404)), new RegExp(NO_TRANSCRIPT)],
    [async () => Promise.reject(new Refusal('t.json is too large to read here, or isn\'t in storage: fetch it instead', 413)), new RegExp(TOO_LARGE)],
  ] as [SongApi['read'], RegExp][]) {
    const f = fake({ read });
    await opened(f);
    await f.store.getState().pick(f.store.getState().groups![0].rows[0]);
    const s = f.store.getState();
    assert.match(s.pickProblem!.message, said);
    assert.equal(s.open, true, 'the dialog stays open');
    assert.equal(f.landed.length, 0);
    assert.equal(f.count('links'), 0);
    assert.equal(s.picked, null);
  }
});

test("a sound that won't load is asked for once more; failing again, the song lands silent with Try again", async () => {
  const f = fake({}, { length: async () => Promise.reject(new Error("can't be played")) });
  await opened(f);
  await f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  assert.deepEqual(f.calls.filter(c => c[0] === 'links').map(c => c[3]), ['master,artwork', 'master']);
  assert.equal(f.landed[0].sound, null);
  assert.equal(f.landed[0].soundNote, NO_SOUND);
  assert.equal(f.landed[0].picture, 'https://storage.invalid/artwork?sig=1');
  assert.equal(f.store.getState().soundProblem, NO_SOUND);

  // "Try again": one call
  await f.store.getState().retrySound();
  assert.equal(f.count('links'), 3);
  // playing does not ask again by itself
  f.addTime(LINKS_OLD + 1);
  await f.store.getState().beforePlay();
  assert.equal(f.count('links'), 3);
});

test('a sound that fails once and loads the second time lands with the second link', async () => {
  let n = 0;
  const f = fake({}, { length: async () => (n++ === 0 ? Promise.reject(new Error('expired')) : 125) });
  await opened(f);
  await f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  assert.equal(f.count('links'), 2);
  assert.equal(f.landed[0].sound, 'https://storage.invalid/master?sig=2');
  assert.equal(f.landed[0].duration, 125);
  assert.equal(f.store.getState().soundProblem, null);
});

test('at play time, links older than 55 minutes are asked for again once; a failure says so and is not tried again until Try again', async () => {
  let failing = false;
  const f = fake({}, { length: async () => (failing ? Promise.reject(new Error('expired')) : 130) });
  await opened(f);
  await f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  assert.equal(f.count('links'), 1);

  f.addTime(LINKS_OLD - 1000);
  await f.store.getState().beforePlay();
  assert.equal(f.count('links'), 1, 'still fresh');

  f.addTime(2000);
  await f.store.getState().beforePlay();
  assert.equal(f.count('links'), 2);
  assert.deepEqual(f.resounded, [{ at: { space: PERSONAL, ref: 'songs/paper-lanterns', title: 'Paper Lanterns', sound: true, picture: true }, links: { sound: 'https://storage.invalid/master?sig=2', picture: 'https://storage.invalid/artwork?sig=2', length: 130 } }]);
  await f.store.getState().beforePlay();
  assert.equal(f.count('links'), 2, 'fresh again');

  failing = true;
  f.addTime(LINKS_OLD + 1);
  await f.store.getState().beforePlay();
  assert.equal(f.count('links'), 3);
  assert.equal(f.store.getState().soundProblem, NO_SOUND);
  await f.store.getState().beforePlay();
  await f.store.getState().beforePlay();
  assert.equal(f.count('links'), 3, 'never a loop');

  failing = false;
  await f.store.getState().retrySound();
  assert.equal(f.count('links'), 4);
  assert.equal(f.store.getState().soundProblem, null);
  assert.equal(f.resounded.length, 2);
});

test('another song on the page: playing asks nothing of the Library', async () => {
  const f = fake();
  await opened(f);
  await f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  f.setPage(null);
  f.addTime(LINKS_OLD * 2);
  await f.store.getState().beforePlay();
  assert.equal(f.count('links'), 1);
});

test('signed out meanwhile, or the membership no longer opens the Library: the one sentence, and the dialog stays open', async () => {
  const out = fake({ list: async () => Promise.reject(new Refusal('Sign in first', 401)) });
  await opened(out);
  assert.deepEqual(out.store.getState().problem, { message: SIGN_IN_AGAIN, again: false, signIn: true });
  assert.equal(out.store.getState().open, true);

  const below = fake({ spaces: async () => Promise.reject(new Refusal(NEEDS_COHORT, 403)) });
  await opened(below);
  assert.deepEqual(below.store.getState().problem, { message: NEEDS_COHORT, again: false });
  assert.equal(below.store.getState().open, true);

  const picking = fake({ read: async () => Promise.reject(new Refusal('Sign in first', 401)) });
  await opened(picking);
  await picking.store.getState().pick(picking.store.getState().groups![0].rows[0]);
  assert.equal(picking.store.getState().pickProblem!.message, SIGN_IN_AGAIN);
  assert.equal(picking.landed.length, 0);
});

test('the spaces not reached: Try again reads them once more', async () => {
  let down = true;
  const f = fake({
    spaces: async () => {
      f.calls.push(['spaces']);
      if (down) throw new Error('offline');
      return { spaces: [overview(PERSONAL, 'Personal', ['songs'])] };
    },
  });
  await opened(f);
  assert.deepEqual(f.store.getState().problem, { message: "Couldn't reach the Library: offline", again: true });
  down = false;
  f.store.getState().retry();
  await settle();
  await settle();
  assert.equal(f.count('spaces'), 2);
  assert.equal(f.store.getState().problem, null);
  assert.deepEqual(titles(f), [['Personal', ['Paper Lanterns', 'Quiet Harbour']]]);
});

test('a newer pick lands over a slower earlier one', async () => {
  let release: () => void = () => undefined;
  const slow = new Promise<void>(resolve => (release = resolve));
  let first = true;
  const f = fake({
    read: async (space, ref) => {
      if (first) {
        first = false;
        await slow;
      }
      return { text: words.replace('under', ref.includes('open') ? 'over' : 'under') };
    },
  });
  await opened(f);
  const [a] = f.store.getState().groups![0].rows;
  const [b] = f.store.getState().groups![1].rows;
  const one = f.store.getState().pick(a);
  await f.store.getState().pick(b);
  release();
  await one;
  assert.deepEqual(f.landed.map(s => s.title), ['Open Road']);
  assert.equal(f.store.getState().picked?.title, 'Open Road');
});

/* ---------- fix round 1 ---------- */

/** A call that waits until released. */
function gate() {
  let release: () => void = () => undefined;
  const open = new Promise<void>(resolve => (release = resolve));
  return { open, release: () => release() };
}

test('a slow search never lands over a search shown since from what was asked before', async () => {
  const slow = gate();
  const f = fake({
    list: async query => {
      const params = new URLSearchParams(query);
      if (params.get('q') === 'ab') await slow.open;
      return { total: 0, results: params.get('q') === 'ab' ? [song('Abacus Moon')] : [song('Paper Lanterns')] };
    },
  });
  await opened(f);
  f.store.getState().type('ab');
  await f.tick(SEARCH_PAUSE);
  assert.equal(f.store.getState().loading, true);
  // back to the first list, from what was asked before
  f.store.getState().type('');
  await settle();
  assert.equal(f.store.getState().shown, '');
  slow.release();
  await settle();
  await settle();
  assert.equal(f.store.getState().shown, '');
  assert.deepEqual(titles(f)![0][1], ['Paper Lanterns']);
  assert.equal(f.store.getState().loading, false);
});

test('a project, a file or the sample lines picked while a Library song loads: the later pick stays', async () => {
  const slow = gate();
  const f = fake({
    read: async () => {
      await slow.open;
      return { text: words };
    },
  });
  await opened(f);
  const pick = f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  f.pagePick();
  slow.release();
  await pick;
  assert.equal(f.landed.length, 0);
  assert.equal(f.store.getState().picked, null);
  assert.equal(f.store.getState().picking, null);
  assert.equal(f.store.getState().pickProblem, null);
});

test('closing the dialog while a song loads cancels it: nothing lands, nothing is said', async () => {
  const slow = gate();
  const f = fake({
    links: async () => {
      await slow.open;
      return { files: [{ slot: 'master', url: 'https://storage.invalid/master?sig=1' }] };
    },
  });
  await opened(f);
  const pick = f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  await settle();
  f.store.getState().setOpen(false);
  assert.equal(f.store.getState().picking, null);
  slow.release();
  await pick;
  assert.equal(f.landed.length, 0);
  assert.equal(f.store.getState().picked, null);
  assert.equal(f.store.getState().pickProblem, null);
  assert.equal(f.store.getState().open, false);
});

test('the sound failing in the player asks for the links once more; failing again, it plays silent with Try again', async () => {
  const f = fake();
  await opened(f);
  await f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  assert.equal(f.count('links'), 1);

  await f.store.getState().mediaFailed();
  assert.equal(f.count('links'), 2);
  assert.equal(f.resounded.length, 1);
  assert.equal(f.store.getState().soundProblem, null);

  // the new link fails in the player too: no second ask, the song plays silent on the plain backdrop
  await f.store.getState().mediaFailed();
  assert.equal(f.count('links'), 2);
  assert.equal(f.store.getState().soundProblem, NO_SOUND);
  assert.deepEqual(f.resounded.at(-1), { at: f.store.getState().picked, links: null });
  await f.store.getState().mediaFailed();
  assert.equal(f.count('links'), 2, 'never a loop');
  assert.equal(f.resounded.length, 2);

  // "Try again" asks once, and gives the player its sound back
  await f.store.getState().retrySound();
  assert.equal(f.count('links'), 3);
  assert.equal(f.store.getState().soundProblem, null);
  assert.notEqual((f.resounded.at(-1) as { links: unknown }).links, null);
});

test('the sound failing in the player, and the links not had again: the sentence, silent, one ask only', async () => {
  let down = false;
  const f = fake({
    links: async (space, ref, slots) => {
      f.calls.push(['links', space, ref, slots]);
      if (down) throw new Error('offline');
      return { files: slots.split(',').map(slot => ({ slot, url: `https://storage.invalid/${slot}?sig=x` })) };
    },
  });
  await opened(f);
  await f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  down = true;
  await f.store.getState().mediaFailed();
  assert.equal(f.count('links'), 2);
  assert.equal(f.store.getState().soundProblem, NO_SOUND);
  assert.deepEqual(f.resounded, [{ at: f.store.getState().picked, links: null }]);
  await f.store.getState().mediaFailed();
  assert.equal(f.count('links'), 2);
});

test("a refresh that fails for one song after another landed says nothing about the new one", async () => {
  const slow = gate();
  let n = 0;
  const f = fake({
    links: async (space, ref, slots) => {
      f.calls.push(['links', space, ref, slots]);
      if (++n === 2) {
        await slow.open;
        throw new Error('expired');
      }
      return { files: slots.split(',').map(slot => ({ slot, url: `https://storage.invalid/${slot}?sig=${n}` })) };
    },
  });
  await opened(f);
  await f.store.getState().pick(f.store.getState().groups![0].rows[0]);
  f.addTime(LINKS_OLD + 1);
  const refresh = f.store.getState().beforePlay();
  // another Library song lands meanwhile
  await f.store.getState().pick(f.store.getState().groups![1].rows[0]);
  assert.equal(f.store.getState().picked?.title, 'Open Road');
  slow.release();
  await refresh;
  assert.equal(f.store.getState().soundProblem, null);
  assert.deepEqual(f.resounded, []);
});
