import { createStore } from 'zustand/vanilla';
import { NEEDS_COHORT } from '@/lib/cloud-library';
import { listQuery, type EntryRow, type SpaceOverview } from '@/lib/cloud-library/view';
import { linesFromLibraryText, type Line } from '@/lib/lyric-maker/transcript';
import { atMost } from './looks-store';

/*
 * "A Library song": the song dialog's state and actions, apart from the page's store. The dialog lists
 * the songs that have a transcript in every space the account can open, searches them, and picks one:
 * its transcript read once, its sound and picture as signed links asked for once. The Library's calls
 * and the page are handed in (`makeLibrarySong`), so all of it is tested with a fake
 * (library-song-store.test.ts); components/lyric-maker/use-library-song.ts wires the real ones.
 *
 * Every call here is one of the Library's counted reads, so they are kept few: none until the dialog
 * opens; opening it reads the spaces once and lists each song collection once; a search waits for a
 * 300 ms pause and 2 letters (or none), and a search made before in the same opening is not asked again;
 * a pick is one read and one call for the links. The signed links are secrets that last an hour: they go
 * to the page and nowhere else, never into this state.
 */

/** The Library's calls the dialog makes (components/cloud-library/api.ts). */
export type SongApi = {
  spaces: () => Promise<{ spaces: SpaceOverview[] }>;
  list: (query: string) => Promise<{ total: number; results: EntryRow[] }>;
  /** `from`: a timed transcript's words from there on, uncut */
  read: (space: string, ref: string, what: string, from?: number) => Promise<{ text: string }>;
  /** signed links to the entry's files in these slots (comma-separated) */
  links: (space: string, ref: string, slots: string) => Promise<{ files: { slot: string; url: string }[] }>;
};

/** A song ready to land on the page: the links are its sound and picture (each null when it has none). */
export type LibrarySong = { space: string; ref: string; title: string; lines: Line[]; duration: number; sound: string | null; picture: string | null; soundNote?: string };

/** What the dialog needs of the page. */
export type SongPage = {
  land: (song: LibrarySong) => Promise<void>;
  /** new links for the song on the page (the same files): its sound and picture again; null: silent, on the plain backdrop */
  resound: (at: { space: string; ref: string }, links: { sound: string | null; picture: string | null; length: number | null } | null) => void;
  /** how many picks of any kind the page has started: one started after a Library pick began wins over it */
  picksStarted: () => number;
  /** the Library song on the page; null when another kind of song is */
  onPage: () => { space: string; ref: string } | null;
  /** the sound's length in seconds, read from its first bytes; throws when it can't be played */
  soundLength: (url: string) => Promise<number>;
  now: () => number;
  /** runs `fn` after `ms`; the answer cancels it */
  after: (ms: number, fn: () => void) => () => void;
};

/** A song as the dialog lists it: its name and one line under it (artist, length), nothing else. */
export type SongRow = { space: string; ref: string; title: string; line: string; sound: boolean; picture: boolean };

/** One song collection's songs; `problem` when its list failed (the others still list). */
export type SongGroup = { space: string; spaceName: string; collection: string; rows: SongRow[]; problem: string | null };

/** What went wrong, as one sentence; `again`: "Try again" can help (not for signing in, nor the membership). */
export type Trouble = { message: string; again: boolean; signIn?: boolean };

export type LibrarySongState = {
  open: boolean;
  /** the song collections of the spaces the account can open; null until read in this opening */
  collections: { space: string; spaceName: string; collection: string }[] | null;
  /** what is typed */
  query: string;
  /** the search the groups show; null while none has answered */
  shown: string | null;
  groups: SongGroup[] | null;
  loading: boolean;
  /** the spaces couldn't be read, or the Library refused */
  problem: Trouble | null;
  /** the song being opened, by `<space>/<ref>` */
  picking: string | null;
  pickProblem: Trouble | null;
  /** the Library song last landed: its name, and whether it has a sound and a picture */
  picked: { space: string; ref: string; title: string; sound: boolean; picture: boolean } | null;
  /** when the page's links were asked for (ms) */
  linksAt: number | null;
  /** asking for the links again: on play once they are old, or "Try again" */
  refreshing: boolean;
  /** the sound couldn't be had, even asked for again: "Try again" */
  soundProblem: string | null;

  setOpen: (open: boolean) => void;
  /** typed in the search box: searched after a 300 ms pause */
  type: (query: string) => void;
  /** "Try again" in the dialog */
  retry: () => void;
  pick: (row: SongRow) => Promise<void>;
  /** the player starts: links older than 55 minutes are asked for again, once */
  beforePlay: () => Promise<void>;
  /** "Try again" under the song when its sound couldn't be had */
  retrySound: () => Promise<void>;
  /** the player couldn't load the song's sound or picture: its links asked for once more, then it plays silent */
  mediaFailed: () => Promise<void>;
};

/** A search waits for this pause in typing (ms). */
export const SEARCH_PAUSE = 300;
/** Signed links last an hour: past this age (ms) they are asked for again before playing. */
export const LINKS_OLD = 55 * 60 * 1000;
/** The template the Library's song collections are made from. */
const SONGS = 'songs';

export const SIGN_IN_AGAIN = 'Sign in again to use the Library.';
export const NO_SOUND = "The song's sound couldn't be loaded, so the words play without sound.";
export const TOO_LARGE = "This song's transcript is too large to play here.";
export const NO_TRANSCRIPT = "This song has no transcript the page can read.";
export const COUNTED = "Each list, search and song you open here is one of the Library's counted reads.";

/** A refusal already worded for the person. */
class Plain extends Error {}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const statusOf = (e: unknown) => (typeof e === 'object' && e !== null && typeof (e as { status?: unknown }).status === 'number' ? (e as { status: number }).status : 0);

/** A failed call as one sentence: the Library's own for a refusal, else what failed with "Try again". */
export const troubleOf = (e: unknown, doing: string): Trouble => {
  const status = statusOf(e);
  if (status === 401) return { message: SIGN_IN_AGAIN, again: false, signIn: true };
  if (status === 403) return { message: why(e) || NEEDS_COHORT, again: false };
  return { message: `Couldn't ${doing}: ${why(e)}`, again: true };
};

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** A listed entry as a row: its name, and its artist and length when it has them. Nothing else of it. */
const rowOf = (space: string, entry: EntryRow): SongRow => ({
  space,
  ref: entry.ref,
  title: entry.title,
  line: [text(entry.facts.artist), text(entry.facts.duration)].filter(Boolean).join(' · '),
  sound: (entry.has.master ?? 0) > 0,
  picture: (entry.has.artwork ?? 0) > 0,
});

const keyOf = (at: { space: string; ref: string }) => `${at.space}/${at.ref}`;

/** A search as it is sent: trimmed; one letter is no search. */
const searchable = (query: string): string | null => {
  const q = query.trim();
  return q.length === 1 ? null : q;
};

export function makeLibrarySong(api: SongApi, page: SongPage) {
  /** this opening's searches, by what was searched: one asked before is shown again, not asked */
  let found = new Map<string, SongGroup[]>();
  let cancelWait: (() => void) | null = null;
  /** only the newest search and the newest pick land */
  let searches = 0;
  let picks = 0;
  /** the song on the page: a load failure in the player asked for its links once already; it then played silent */
  let mediaRetried = false;
  let gaveUp = false;

  const store = createStore<LibrarySongState>()((set, get) => {
    /** Each song collection listed for the search (three at a time); one failing leaves the others. */
    const search = async (q: string) => {
      const collections = get().collections;
      if (!collections) return;
      // a ticket first, a search shown from what was asked before included, so a slower one never lands over it
      const mine = ++searches;
      const cached = found.get(q);
      if (cached) {
        set({ groups: cached, shown: q, loading: false });
        return;
      }
      set({ loading: true });
      const lists = await atMost(3, collections, c => api.list(listQuery({ space: c.space, collection: c.collection, q, files: 'has:transcript' })));
      if (mine !== searches) return;
      const groups = collections.map((c, n): SongGroup => {
        const result = lists[n];
        return result.status === 'fulfilled'
          ? { ...c, rows: result.value.results.map(entry => rowOf(c.space, entry)), problem: null }
          : { ...c, rows: [], problem: troubleOf(result.reason, `list the songs of ${c.spaceName}`).message };
      });
      // a refusal of every list is the dialog's one sentence
      const refused = lists.find(r => r.status === 'rejected' && [401, 403].includes(statusOf(r.reason)));
      if (refused && lists.every(r => r.status === 'rejected')) {
        set({ loading: false, problem: troubleOf((refused as PromiseRejectedResult).reason, 'list the songs') });
        return;
      }
      // a search that failed anywhere is asked again next time
      if (groups.every(g => !g.problem)) found.set(q, groups);
      set({ groups, shown: q, loading: false, problem: null });
    };

    /** The opening's first read: the spaces, then the songs. */
    const load = async () => {
      set({ loading: true, problem: null });
      try {
        const { spaces } = await api.spaces();
        const collections = spaces.flatMap(o =>
          o.collections.filter(c => c.template === SONGS).map(c => ({ space: o.space.id, spaceName: o.space.name, collection: c.slug })),
        );
        set({ collections });
        if (!get().open) return set({ loading: false });
        if (!collections.length) return set({ groups: [], shown: '', loading: false });
        await search(searchable(get().query) ?? '');
      } catch (e) {
        set({ loading: false, problem: troubleOf(e, 'reach the Library') });
      }
    };

    /** The sound checked by loading its first bytes; asked for once more when it fails. Null: no sound. */
    const checkedSound = async (at: { space: string; ref: string }, url: string): Promise<{ url: string; length: number } | null> => {
      try {
        return { url, length: await page.soundLength(url) };
      } catch {
        // a link may have gone stale or failed on the way: one more, then none
        try {
          const again = (await api.links(at.space, at.ref, 'master')).files.find(f => f.slot === 'master')?.url;
          return again ? { url: again, length: await page.soundLength(again) } : null;
        } catch {
          return null;
        }
      }
    };

    /** Still the song on the page, and the dialog's last pick. */
    const current = (picked: LibrarySongState['picked']) => {
      const here = page.onPage();
      return !!picked && get().picked === picked && !!here && keyOf(here) === keyOf(picked);
    };

    /** The song's links again (one call), its sound checked, handed to the page. True when they were. */
    const refreshLinks = async (): Promise<boolean> => {
      const picked = get().picked;
      if (!picked || !current(picked) || get().refreshing) return false;
      set({ refreshing: true });
      try {
        const slots = [picked.sound && 'master', picked.picture && 'artwork'].filter(Boolean).join(',');
        const { files } = await api.links(picked.space, picked.ref, slots);
        const sound = files.find(f => f.slot === 'master')?.url ?? null;
        const picture = files.find(f => f.slot === 'artwork')?.url ?? null;
        let length: number | null = null;
        if (picked.sound) {
          if (!sound) throw new Error('no sound');
          length = await page.soundLength(sound);
        }
        if (!current(picked)) return false;
        page.resound(picked, { sound, picture, length });
        set({ linksAt: page.now(), soundProblem: null });
        return true;
      } catch (e) {
        // another song landed meanwhile: nothing is said about it
        if (!current(picked)) return false;
        const status = statusOf(e);
        set({ soundProblem: status === 401 || status === 403 ? troubleOf(e, '').message : NO_SOUND });
        return false;
      } finally {
        set({ refreshing: false });
      }
    };

    /** The song plays silent on the plain backdrop, with the sentence and "Try again": nothing more is asked by itself. */
    const giveUp = (picked: NonNullable<LibrarySongState['picked']>) => {
      gaveUp = true;
      page.resound(picked, null);
      set(s => ({ soundProblem: s.soundProblem ?? NO_SOUND }));
    };

    return {
      open: false,
      collections: null,
      query: '',
      shown: null,
      groups: null,
      loading: false,
      problem: null,
      picking: null,
      pickProblem: null,
      picked: null,
      linksAt: null,
      refreshing: false,
      soundProblem: null,

      setOpen: open => {
        if (open === get().open) return;
        cancelWait?.();
        cancelWait = null;
        if (!open) {
          // a song still loading is let go of: the song on the page stays
          searches++;
          picks++;
          set({ open: false, loading: false, picking: null });
          return;
        }
        // a new opening asks again: what the Library holds may have changed meanwhile
        found = new Map();
        set({ open: true, collections: null, query: '', shown: null, groups: null, problem: null, pickProblem: null });
        void load();
      },

      type: query => {
        set({ query });
        cancelWait?.();
        cancelWait = null;
        const q = searchable(query);
        if (q === null || !get().collections?.length) return;
        if (found.has(q)) return void search(q);
        cancelWait = page.after(SEARCH_PAUSE, () => {
          cancelWait = null;
          void search(q);
        });
      },

      retry: () => {
        if (get().loading) return;
        if (!get().collections) return void load();
        set({ problem: null });
        void search(searchable(get().query) ?? '');
      },

      pick: async row => {
        const mine = ++picks;
        const startedAt = page.picksStarted();
        const at = { space: row.space, ref: row.ref };
        set({ picking: keyOf(at), pickProblem: null });
        // a newer pick here, the dialog closed, or any pick started on the page since: this one lets go
        const stale = () => mine !== picks || page.picksStarted() !== startedAt;
        try {
          // the transcript's words, uncut (a whole read stops at 60,000 characters)
          let text: string;
          try {
            text = (await api.read(row.space, row.ref, 'transcript', 0)).text;
          } catch (e) {
            const status = statusOf(e);
            if (status === 413) throw new Plain(TOO_LARGE);
            if (status === 404 || status === 415) throw new Plain(NO_TRANSCRIPT);
            throw e;
          }
          if (stale()) return;
          const words = linesFromLibraryText(text);
          if ('problem' in words) return set({ pickProblem: { message: words.problem, again: false } });
          const slots = [row.sound && 'master', row.picture && 'artwork'].filter(Boolean).join(',');
          const files = slots ? (await api.links(row.space, row.ref, slots)).files : [];
          if (stale()) return;
          const linked = files.find(f => f.slot === 'master')?.url ?? null;
          const picture = files.find(f => f.slot === 'artwork')?.url ?? null;
          const sound = linked ? await checkedSound(at, linked) : null;
          if (stale()) return;
          const end = Math.max(...words.lines.map(l => l.end));
          const lost = row.sound && !sound;
          const landing = page.land({
            ...at,
            title: row.title,
            lines: words.lines,
            duration: sound ? Math.max(sound.length, end) : end + 2,
            sound: sound?.url ?? null,
            picture,
            ...(lost && { soundNote: NO_SOUND }),
          });
          // it took its place among the page's picks: from here only a newer pick replaces it
          if (mine === picks) set({ picking: null });
          await landing;
          const here = page.onPage();
          if (!here || keyOf(here) !== keyOf(at)) return;
          mediaRetried = false;
          gaveUp = false;
          set({
            picked: { ...at, title: row.title, sound: row.sound, picture: row.picture },
            linksAt: page.now(),
            soundProblem: lost ? NO_SOUND : null,
            open: false,
          });
        } catch (e) {
          if (!stale()) set({ pickProblem: e instanceof Plain ? { message: e.message, again: false } : troubleOf(e, `open ${row.title}`) });
        } finally {
          // overtaken by a pick on the page, it is no longer being opened either
          if (mine === picks) set({ picking: null });
        }
      },

      beforePlay: async () => {
        const s = get();
        if (!s.picked?.sound || s.soundProblem || s.refreshing || s.linksAt === null || page.now() - s.linksAt < LINKS_OLD) return;
        await refreshLinks();
      },

      retrySound: async () => {
        if (get().refreshing) return;
        if (await refreshLinks()) {
          // the person's own try: a load failure in the player may ask once more again
          mediaRetried = false;
          gaveUp = false;
        }
      },

      mediaFailed: async () => {
        const picked = get().picked;
        if (!picked || !current(picked) || get().refreshing || gaveUp) return;
        if (mediaRetried || get().soundProblem) return giveUp(picked);
        mediaRetried = true;
        if (!(await refreshLinks()) && current(picked)) giveUp(picked);
      },
    };
  });
  return store;
}
