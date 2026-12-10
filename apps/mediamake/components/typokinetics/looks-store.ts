import { createStore } from 'zustand/vanilla';
import { NEEDS_COHORT } from '@/lib/cloud-library';
import { canChange, type EntryRow, type SpaceOverview } from '@/lib/cloud-library/view';
import {
  applyLook,
  freeName,
  isSafeScore,
  LOOK_SLOT,
  lookFields,
  lookFileName,
  lookFileText,
  lookNamed,
  lookRowOf,
  LOOKS,
  LOOKS_NAME,
  nameOfFile,
  unsharableSection,
  unsharableSentence,
  type LookRow,
} from '@/lib/typokinetics/looks';
import { sameScore, parseTypeFile } from '@/lib/typokinetics/type-file';
import { foreignScore, styleOf } from '@/lib/typokinetics/score';
import type { ShelfCard } from '@/lib/typokinetics/shelf';
import type { Region, TypeScore } from '@/lib/typokinetics/types';
import { tierHasFeature, type MemberTier } from '@/lib/memberships/tiers';

/*
 * The saved looks' state and actions, apart from the page's store: who can save, My looks (listed when
 * the tab is first opened, on Refresh and after a save), using a look, opening a ?look= link, and saving
 * one. The Library's calls and the page are handed in (`makeLooks`), so all of it is tested with a fake
 * (looks-store.test.ts); components/typokinetics/use-looks.ts wires the real ones.
 *
 * Every list and read is one of the Library's counted calls: none on page load, none on the Styles tab.
 */

/** The Library's calls the looks make (components/cloud-library/api.ts, and /api/me for who is signed in). */
export type LooksApi = {
  /** who is signed in; null when no one is */
  me: () => Promise<{ clientId: string; tier: MemberTier } | null>;
  spaces: () => Promise<{ spaces: SpaceOverview[] }>;
  newCollection: (space: string, template: string) => Promise<unknown>;
  list: (query: string) => Promise<{ total: number; results: EntryRow[] }>;
  /** sends one file to the space's storage for the collection; its SHA-256 */
  upload: (space: string, file: File, collection: string) => Promise<string>;
  save: (body: { space: string; collection: string; slug?: string; fields: Record<string, unknown>; files: { slot: string; sha256: string; name: string }[] }) => Promise<{ ref: string; created: boolean }>;
  read: (space: string, ref: string, what: string) => Promise<{ text: string; file?: { name: string } }>;
};

/** What the looks need of the page. */
export type LooksPage = {
  /** the score on the page, its region, and dark or light when the person changed it */
  now: () => { score: TypeScore; region: Region | null; picture?: 'dark' | 'light' };
  /** the engine version the page runs */
  engine: () => Promise<string>;
  /** the styles on the shelf */
  cards: readonly ShelfCard[];
  /** the picked song's sections (base labels) */
  songSections: () => string[];
  /** lays a score on the page, and plays it */
  lay: (score: TypeScore, picture?: 'dark' | 'light') => void;
  /** the Library is open to every signed-in account here (next dev, as the server's own check) */
  devOpen: boolean;
};

export type Who = 'asking' | 'out' | 'below' | 'can';

/** A refusal (sign in, the cohort, not given to you) told apart from a failure to reach the Library ("Try again"). */
export type Problem = { kind: 'signin' | 'cohort' | 'refused' | 'failed'; message: string };

/**
 * A space a look can be saved in: the personal one first, then each project the person can add to.
 * `hasLooks`: it has a Lyric looks collection of its own. `heldBy`: a collection shared with it holds the
 * id lyric-looks, so its own can't be made (who shares it, as far as the Library says; null when it doesn't).
 */
export type SaveSpace = { id: string; name: string; personal: boolean; hasLooks: boolean; heldBy?: string | null };

/** The look laid on the page: its name, where it is saved (none for a link's score), its score as laid, the styles the shelf lacks. */
export type Applied = { name: string; space?: string; entry?: string; score: TypeScore; missing: string[] };

/** What the dialog sends: `madeOn` is the "Tuned on" text the person saw and could clear (empty: not sent). */
export type SaveAsk = { space: string; name: string; suits?: string; notes?: string; madeOn?: string; replace?: boolean };

export type SaveAnswer =
  | { kind: 'saved'; message: string }
  /** a look has that name in the space: the dialog asks "Save as a new look" (the suggestion) or "Replace <name>" */
  | { kind: 'exists'; name: string; suggestion: string; trashed?: boolean }
  | { kind: 'failed'; message: string };

/** A save that stopped part-way: what exists now, so Save again finishes it instead of making a second copy. */
type Pending = { key: string; made: boolean; sha?: string };

/** The left pane's tabs. */
export type LeftTab = 'styles' | 'looks' | 'references';

export type LooksState = {
  who: Who;
  /** the left pane's tab: the search box searches looks while My looks is open */
  tab: LeftTab;
  /** My looks was opened once */
  opened: boolean;
  listing: boolean;
  /** listed at least once */
  listed: boolean;
  looks: LookRow[];
  /** the spaces whose looks are known (listed, or known to have none) */
  known: string[];
  /** the whole list couldn't be had */
  listProblem: Problem | null;
  /** the spaces whose list failed, by name, while the others listed */
  failedSpaces: string[];
  /** where a look can be saved; null until asked */
  spaces: SaveSpace[] | null;
  applied: Applied | null;
  /** the look being read, by its ref */
  reading: string | null;
  /** a ?look= that couldn't be opened */
  linkProblem: Problem | null;
  /** link parameters that couldn't be read */
  linkBad: ('s' | 'look')[];
  /** the page plays a score a share link (?s=) brought */
  fromShare: boolean;
  lastError: string | null;
  pending: Pending | null;

  ask: () => Promise<void>;
  /** A tab of the left pane: My looks lists the first time it is opened. */
  showTab: (tab: LeftTab) => void;
  /** My looks opened: listed the first time */
  open: () => Promise<void>;
  refresh: () => Promise<void>;
  /** the spaces to save in, for the dialog (from the last list, else one call) */
  loadSpaces: () => Promise<void>;
  use: (look: LookRow) => Promise<void>;
  /** a ?look= link: one read; true when it was laid on the page */
  openLinked: (look: { space: string; entry: string }) => Promise<boolean>;
  /** `again`: after the Library said the collection exists, the save is tried once more with the spaces read again */
  save: (ask: SaveAsk, again?: boolean) => Promise<SaveAnswer>;
};

/** A look whose file is not a score this page can read: trying again won't help. */
class Unreadable extends Error {}

export const UNREADABLE = "This look's file isn't one the page can read, so it was left alone.";

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const statusOf = (e: unknown) => (typeof e === 'object' && e !== null && typeof (e as { status?: unknown }).status === 'number' ? (e as { status: number }).status : 0);

/** A failed call as a person reads it: the Library refusing (signed out, the cohort, not given) or not reached. */
export const problemOf = (e: unknown): Problem => {
  if (e instanceof Unreadable) return { kind: 'refused', message: e.message };
  const status = statusOf(e);
  if (status === 401) return { kind: 'signin', message: why(e) };
  if (status === 403 && why(e) === NEEDS_COHORT) return { kind: 'cohort', message: why(e) };
  if (status === 403 || status === 404) return { kind: 'refused', message: why(e) };
  return { kind: 'failed', message: why(e) };
};

/** Runs `fn` over the items, at most `n` at a time, each settled. */
export async function atMost<T, R>(n: number, items: T[], fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const at = next++;
      try {
        out[at] = { status: 'fulfilled', value: await fn(items[at]) };
      } catch (reason) {
        out[at] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

/** The query that lists one space's looks. */
const listQuery = (space: string, collection: string) => `space=${space}&collection=${collection}&limit=200`;

/** The spaces to save in: those the person can add to, by the Library's own rule (canChange), the personal one first (the Library sorts them so). */
const saveSpacesOf = (spaces: SpaceOverview[]): SaveSpace[] =>
  spaces
    .filter(o => canChange(o.space))
    .map(o => {
      const hasLooks = o.collections.some(c => c.slug === LOOKS && !c.shared);
      const alias = o.collections.find(c => c.slug === LOOKS && c.shared);
      return { id: o.space.id, name: o.space.name, personal: o.space.personal, hasLooks, ...(!hasLooks && alias && { heldBy: alias.shared?.by ?? null }) };
    });

/** Why a look can't be saved in a space whose id lyric-looks a shared collection holds. */
export const heldSentence = (space: string, by: string | null | undefined) =>
  `The ${space} space has a Lyric looks collection shared with it${by ? ` by ${by}` : ''}, and it holds the id lyric-looks, so the space's own Lyric looks collection can't be made here. Its looks are listed under My looks, marked as shared. To save looks of your own in this space, leave that shared collection on the Library page (/app/library) first, or save in another space.`;

/** An own look's row, or a shared one's (marked, and by whom as far as the Library says). */
const rowsOf = (results: EntryRow[], shared: { by: string } | undefined): LookRow[] =>
  results
    .map(lookRowOf)
    .filter((l): l is LookRow => !!l)
    .map(l => (shared ? { ...l, shared: true, sharedBy: l.sharedBy ?? shared.by } : l));

export function makeLooks(api: LooksApi, page: LooksPage) {
  const store = createStore<LooksState>()((set, get) => {
    /** Lists every space's looks, three at a time; one failing leaves the others. */
    const listAll = async () => {
      set({ listing: true, listProblem: null });
      try {
        const { spaces } = await api.spaces();
        set({ spaces: saveSpacesOf(spaces) });
        const targets = spaces.flatMap(o => o.collections.filter(c => c.template === LOOKS).map(c => ({ space: o.space, collection: c.slug, shared: c.shared })));
        const lists = await atMost(3, targets, t => api.list(listQuery(t.space.id, t.collection)));
        const looks: LookRow[] = [];
        const failed = new Set<string>();
        lists.forEach((result, i) => {
          if (result.status === 'fulfilled') looks.push(...rowsOf(result.value.results, targets[i].shared));
          else failed.add(targets[i].space.name);
        });
        const failedIds = new Set(targets.filter(t => failed.has(t.space.name)).map(t => t.space.id));
        set({ looks, listed: true, failedSpaces: [...failed], known: spaces.map(o => o.space.id).filter(id => !failedIds.has(id)), lastError: null });
      } catch (e) {
        set({ listProblem: problemOf(e), lastError: why(e) });
      } finally {
        set({ listing: false });
      }
    };

    /** One space's own looks again (its own Lyric looks collection), in place of what was listed of them. */
    const listSpace = async (space: string): Promise<LookRow[]> => {
      const rows = rowsOf((await api.list(listQuery(space, LOOKS))).results, undefined);
      set(s => ({ looks: [...s.looks.filter(l => l.space !== space || l.shared || !l.ref.startsWith(`${LOOKS}/`)), ...rows], known: [...new Set([...s.known, space])] }));
      return rows;
    };

    /** Names a space's trash holds (the Library said so on a save): no look of the page's can take them. */
    const trashed = new Map<string, string[]>();
    const trashedIn = (space: string) => trashed.get(space) ?? [];

    /** The spaces again, after the Library said a collection exists that the page didn't know of. */
    const rereadSpaces = async (): Promise<SaveSpace[]> => {
      const fresh = saveSpacesOf((await api.spaces()).spaces);
      set({ spaces: fresh });
      return fresh;
    };

    /** Reads a look's file and lays it on the page. */
    const readAndLay = async (space: string, ref: string, name: string | null): Promise<Applied> => {
      const read = await api.read(space, ref, LOOK_SLOT);
      const file = parseTypeFile(read.text);
      // another person's look is not trusted: a score that isn't safe (a prototype key, a path for an id) is never laid
      if (!file || !isSafeScore(file.score) || !styleOf(file.score.default)) throw new Unreadable(UNREADABLE);
      // and its options are only those the shelf's cards declare (foreignScore)
      const { score, missing } = applyLook({ ...file, score: foreignScore(file.score, page.cards) }, page.cards.map(card => card.id), page.songSections());
      page.lay(score, file.picture);
      const entry = ref.split('/')[1];
      return { name: name ?? nameOfFile(read.file?.name) ?? entry, space, entry, score, missing };
    };

    return {
      who: 'asking',
      tab: 'styles',
      opened: false,
      listing: false,
      listed: false,
      looks: [],
      known: [],
      listProblem: null,
      failedSpaces: [],
      spaces: null,
      applied: null,
      reading: null,
      linkProblem: null,
      linkBad: [],
      fromShare: false,
      lastError: null,
      pending: null,

      ask: async () => {
        let who: Who = 'out';
        try {
          const me = await api.me();
          who = !me ? 'out' : page.devOpen || tierHasFeature(me.tier, 'cloudLibrary') ? 'can' : 'below';
        } catch {
          who = 'out';
        }
        set({ who });
        if (who === 'can' && get().opened && !get().listed && !get().listing) await listAll();
      },

      showTab: tab => {
        set({ tab });
        if (tab === 'looks') void get().open();
      },

      open: async () => {
        if (get().opened) return;
        set({ opened: true });
        if (get().who === 'can') await listAll();
      },

      refresh: async () => {
        if (get().who === 'can' && !get().listing) await listAll();
      },

      loadSpaces: async () => {
        if (get().spaces) return;
        try {
          set({ spaces: saveSpacesOf((await api.spaces()).spaces) });
        } catch (e) {
          set({ lastError: why(e) });
          throw e;
        }
      },

      use: async look => {
        set({ reading: look.ref, lastError: null });
        try {
          const applied = await readAndLay(look.space, look.ref, look.name);
          // only a look in the space's own Lyric looks collection has a link of its own
          set({ applied: !look.shared && look.ref.startsWith(`${LOOKS}/`) ? applied : { ...applied, space: undefined, entry: undefined } });
        } catch (e) {
          const problem = problemOf(e);
          set({ lastError: e instanceof Unreadable ? problem.message : problem.kind === 'failed' ? `Couldn't open the look ${look.name}: ${problem.message}` : problem.message });
        } finally {
          set({ reading: null });
        }
      },

      openLinked: async ({ space, entry }) => {
        set({ linkProblem: null });
        try {
          set({ applied: await readAndLay(space, `${LOOKS}/${entry}`, null), lastError: null });
          return true;
        } catch (e) {
          set({ linkProblem: problemOf(e), lastError: why(e) });
          return false;
        }
      },

      save: async (ask, again = true) => {
        const name = ask.name.trim();
        const space = get().spaces?.find(s => s.id === ask.space);
        if (!name) return { kind: 'failed', message: 'Give the look a name.' };
        if (!space) return { kind: 'failed', message: 'Pick a space to save it in.' };
        const now = page.now();
        if (!styleOf(now.score.default)) return { kind: 'failed', message: 'Pick a style first.' };
        // a look no one could open again is never written
        const unsharable = unsharableSection(now.score);
        if (unsharable !== null) return { kind: 'failed', message: unsharableSentence(unsharable) };
        const where = `the ${space.name} space`;
        if (!space.hasLooks && space.heldBy !== undefined) return { kind: 'failed', message: heldSentence(space.name, space.heldBy) };
        const key = JSON.stringify({ space: space.id, name, replace: !!ask.replace, score: now.score, region: now.region, picture: now.picture ?? null });
        const pending = get().pending?.key === key ? get().pending : null;

        // the names in the space: from the list when it was listed, else one list of it
        let inSpace: LookRow[] = [];
        if (space.hasLooks) {
          try {
            inSpace = get().known.includes(space.id) ? get().looks.filter(l => l.space === space.id && !l.shared && l.ref.startsWith(`${LOOKS}/`)) : await listSpace(space.id);
          } catch (e) {
            set({ lastError: why(e) });
            return { kind: 'failed', message: `Couldn't check the names in ${where}, so nothing was saved: ${why(e)}` };
          }
        }
        const taken = () => [...inSpace.map(l => l.name), ...trashedIn(space.id)];
        const existing = lookNamed(inSpace, name);
        if (existing && !ask.replace) return { kind: 'exists', name: existing.name, suggestion: freeName(name, taken()) };
        if (!existing && lookNamed(trashedIn(space.id).map(n => ({ name: n })), name)) return { kind: 'exists', name, suggestion: freeName(name, taken()), trashed: true };

        // 1. the collection, made from the template when the space has none
        let made = pending?.made ?? false;
        if (!space.hasLooks) {
          try {
            await api.newCollection(space.id, LOOKS);
          } catch (e) {
            set({ lastError: why(e) });
            // the Library has one by that id already: made meanwhile (then it is used, and its names checked), or a shared one holding the id
            if (statusOf(e) === 409 && again) {
              let now: SaveSpace | undefined;
              try {
                now = (await rereadSpaces()).find(s => s.id === space.id);
              } catch (e2) {
                return { kind: 'failed', message: `Couldn't make the ${LOOKS_NAME} collection in ${where}, so nothing was saved: ${why(e2)}` };
              }
              if (now?.hasLooks) return get().save(ask, false);
              if (now && now.heldBy !== undefined) return { kind: 'failed', message: heldSentence(now.name, now.heldBy) };
            }
            return { kind: 'failed', message: `Couldn't make the ${LOOKS_NAME} collection in ${where}, so nothing was saved: ${why(e)}` };
          }
          made = true;
          set(s => ({ spaces: s.spaces?.map(one => (one.id === space.id ? { ...one, hasLooks: true } : one)) ?? null, known: [...new Set([...s.known, space.id])] }));
        }

        // 2. the look's file
        let sha = pending?.sha;
        if (!sha) {
          try {
            const text = lookFileText({ score: now.score, ...(now.region && { region: now.region }), ...(now.picture && { picture: now.picture }), engine: await page.engine(), savedAt: new Date().toISOString() });
            sha = await api.upload(space.id, new File([text], lookFileName(name), { type: 'application/json' }), LOOKS);
          } catch (e) {
            set({ pending: { key, made }, lastError: why(e) });
            return {
              kind: 'failed',
              message: made
                ? `The ${LOOKS_NAME} collection is made in ${where}, but the look's file wasn't sent (${why(e)}). Press Save again to finish.`
                : `The look's file wasn't sent (${why(e)}), so nothing was saved. Press Save again to try again.`,
            };
          }
        }
        set({ pending: { key, made, sha } });

        // 3. the entry
        let saved: { ref: string };
        try {
          saved = await api.save({
            space: space.id,
            collection: LOOKS,
            ...(existing && { slug: existing.entry }),
            fields: lookFields(now.score, { name: existing?.name ?? name, suits: ask.suits, notes: ask.notes, madeOn: ask.madeOn, engine: await page.engine() }),
            files: [{ slot: LOOK_SLOT, sha256: sha, name: lookFileName(existing?.name ?? name) }],
          });
        } catch (e) {
          set({ lastError: why(e) });
          // a look with that id exists after all (saved meanwhile, or in the trash): nothing was written, and nothing is replaced until the person chooses again
          if (statusOf(e) === 409 && !existing) {
            let fresh = inSpace;
            try {
              fresh = await listSpace(space.id);
            } catch {
              // the names as known
            }
            const now = lookNamed(fresh, name);
            if (now) return { kind: 'exists', name: now.name, suggestion: freeName(name, [...fresh.map(l => l.name), ...trashedIn(space.id)]) };
            trashed.set(space.id, [...trashedIn(space.id), name]);
            return { kind: 'exists', name, suggestion: freeName(name, [...fresh.map(l => l.name), ...trashedIn(space.id)]), trashed: true };
          }
          return { kind: 'failed', message: `The look's file is in ${where}${made ? ` (and its ${LOOKS_NAME} collection is made)` : ''}, but the look wasn't written (${why(e)}). Press Save again to finish.` };
        }
        const entry = saved.ref.split('/')[1];
        const shown = existing?.name ?? name;
        set({ pending: null, lastError: null, applied: { name: shown, space: space.id, entry, score: now.score, missing: [] } });
        // the space's list again, so My looks shows it
        await listSpace(space.id).catch(e => set({ lastError: why(e) }));
        return { kind: 'saved', message: existing ? `Replaced the look "${shown}" in ${where}.` : `Saved the look "${shown}" in ${where}.` };
      },
    };
  });
  return store;
}

/** Whether the page still shows the applied look: its score, as laid. */
export const stillShows = (applied: Applied | null, score: TypeScore): boolean => !!applied && sameScore(applied.score, score);
