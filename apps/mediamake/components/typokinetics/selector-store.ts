'use client';

import { useMemo } from 'react';
import { create } from 'zustand';
import { addToCart, CART_KEY, EMPTY_CART, parseCart, parseStars, removeFromCart, setCartNote, setItemNote, setItemOn, STARS_KEY, toggleStar, type Cart, type UseOn } from '@/lib/typokinetics/cart';
import { catalogOf, findLooks, fontLook, keysNow, KINDS, takesFont, type Look, type LookKind } from '@/lib/typokinetics/catalog';
import { parseMix, type FontMix } from '@/lib/typokinetics/font-mixes';
import { hostedSource, loadEngineIndex } from '@/lib/typokinetics/hosted-source';
import { compilePreview, type Preview } from '@/lib/typokinetics/preview';
import { parseSettings, resetValues, SETTINGS_KEY, setValue, type AllValues } from '@/lib/typokinetics/settings';
import { mixOf, parseMixesAnswer, type CloudMix, type MixesAnswer } from '@/lib/typokinetics/cloud-mixes';
import { shelf } from '@/lib/typokinetics/shelf';
import { byStars, NOTHING_WAITING, parseStarsAnswer, parseWaiting, starScore, STARS_WAITING_KEY, waitingAfter, type StarsAnswer, type Waiting } from '@/lib/typokinetics/stars';
import type { PreviewInputJson } from '@/lib/typokinetics/types';
import { repoSource, type ProjectSource } from '@/lib/remotion-editor/source';
import { liveCounts } from './live-cards';

/*
 * State of the /typokinetics page: the kind of look being browsed (word effects, sentence effects, layouts, font mixes),
 * the search, the look that is open, what every look is tried in (a font, the person's words, a
 * frame), the settings changed on a look, the stars with their counts, and the cart of looks with
 * their notes. The cart, the settings and what looks are tried in are kept in this browser; a star is
 * kept there too, and on the account of a signed-in member, where it counts for everyone. The link
 * carries the tab, the search and the open look: ?tab=layout&q=box&open=layout/four-lines-box.
 */

/** Only `next dev` serves the repo. */
export const REPO_AVAILABLE = process.env.NODE_ENV === 'development';

/** What the cards say when the site has no copy of the styles' code. */
export const NO_ENGINE = "The styles can't be played right now.";

const PREVIEW_KEY = 'mediamake:typokinetics-preview';
const MIXES_KEY = 'mediamake:typokinetics-mixes';
/** At most this many font mixes of the person's own are kept. */
export const MOST_MIXES = 30;
/** Typed preview words: at most this many letters are kept. */
export const MOST_WORDS_TEXT = 600;

/** The frame a plain layout is tried in. */
export type FrameShape = 'wide' | 'tall' | 'square';
const SHAPES: FrameShape[] = ['wide', 'tall', 'square'];

/** Where the stars are counted (under /api/catalog, which works signed out). */
const STARS_URL = '/api/catalog/typokinetics-stars';
/** Where the font mixes members saved for everyone are kept. */
const MIXES_URL = '/api/catalog/typokinetics-mixes';

/** Every look on the page, by kind. */
export const CATALOG: Record<LookKind, Look[]> = catalogOf(shelf?.styles ?? []);

const byKey = new Map<string, Look>(Object.values(CATALOG).flatMap(looks => looks.map(look => [look.key, look] as const)));

/** A look as the shelf has it now. */
export const shelfLook = (key: string): Look | undefined => byKey.get(key);

/** The preview every style card draws with: small, silent, on a plain dark backdrop. */
const CARDS_INPUT: PreviewInputJson = { id: 'cards', width: 480, height: 270, fps: 30, picture: 'dark', score: { default: 'kinetic' }, audio: false };

type State = {
  phase: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  /** Where the styles' code comes from: the repo on `next dev`, else the site's own copy. */
  engine: ProjectSource | null;
  /** The compiled preview the style cards draw with; null until it is ready. */
  cards: Preview | null;
  cardsError: string | null;

  kind: LookKind;
  q: string;
  /** The filter word of each tab. */
  group: Partial<Record<LookKind, string>>;
  starredOnly: boolean;
  /** The font every look that can take one is tried in; null for each look's own. Never part of the cart. */
  font: string | null;
  /** Words typed to see in every look; empty for each look's own sample lines. */
  words: string;
  /** The frame a plain layout is tried in. */
  frame: FrameShape;
  /** While a font is tried: the styles that draw their own lettering (so can't show it) are left out of the list. */
  hideOwn: boolean;
  /** The settings changed on a look, by its key. */
  settings: AllValues;

  /** The looks this person starred. */
  stars: string[];
  /** How many members starred each look; empty until the server says. */
  counts: Record<string, number>;
  /** Their stars that are in those counts: the ones kept on their account. */
  counted: string[];
  /** Whether they are signed in; null until the server says. */
  signedIn: boolean | null;
  /** Stars given and taken away that the account has not been told yet. */
  waiting: Waiting;
  /** Each look's stars when the list was last put in order: a star just given doesn't move its card away. */
  order: Record<string, number>;
  cart: Cart;
  /** The font mixes the person built, newest first. */
  mixes: FontMix[];
  /** The font mixes members saved for everyone, newest first; empty until the server says. */
  cloud: CloudMix[];
  /** What this person may do with them: save one (Cohort members), delete any (admins). */
  can: { create: boolean; deleteAny: boolean };
  /** Why they can't save one, in a sentence; null when they can, or before the server says. */
  cantShare: string | null;
  /** The cart's looks are playing in the view (experimental). */
  previewing: boolean;
  /** The look that is open in the view. */
  open: string | null;

  init: () => Promise<void>;
  setKind: (kind: LookKind) => void;
  setQ: (q: string) => void;
  setGroup: (group: string | undefined) => void;
  setStarredOnly: (on: boolean) => void;
  setFont: (font: string | null) => void;
  setWords: (words: string) => void;
  setFrame: (frame: FrameShape) => void;
  setHideOwn: (hideOwn: boolean) => void;
  /** Puts an open look back as it came: its settings, and the font and frame it is tried in. The typed words stay. */
  resetLook: (key: string) => void;
  /** Sets one setting of a look; a value equal to the look's own is not kept. */
  setSetting: (look: Look, name: string, value: unknown) => void;
  /** Puts a look's settings (or only the named ones) back to its own. */
  resetSettings: (key: string, names?: string[]) => void;
  star: (key: string) => void;
  add: (look: Look) => void;
  remove: (key: string) => void;
  note: (key: string, text: string) => void;
  /** The words a word effect in the cart is used on. */
  useOn: (key: string, on: UseOn) => void;
  cartNote: (text: string) => void;
  emptyCart: () => void;
  /** Keeps a font mix the person built (once), and gives its look. */
  saveMix: (mix: FontMix) => Look;
  /** Forgets one, with its star; the cart keeps its own copy. */
  deleteMix: (id: string) => void;
  /** Saves a font mix for everyone (Cohort members). Null when it is saved, else why not. */
  shareMix: (mix: FontMix) => Promise<string | null>;
  /** Deletes a saved mix for everyone (the member who made it, or an admin). Null when it is gone, else why not. */
  unshareMix: (id: string) => Promise<string | null>;
  /** Plays the cart's looks in the view, or goes back to the list. */
  setPreviewing: (on: boolean) => void;
  openLook: (key: string | null) => void;
};

const isKind = (value: string | null): value is LookKind => KINDS.some(k => k.kind === value);

const store = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: the page still works until it is closed
  }
};

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** The person's own font mixes, checked. */
const readMixes = (): FontMix[] => {
  try {
    const raw = JSON.parse(read(MIXES_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    const mixes = raw.map(parseMix).filter((mix): mix is FontMix => !!mix);
    return mixes.filter((mix, i) => mixes.findIndex(other => other.id === mix.id) === i).slice(0, MOST_MIXES);
  } catch {
    return [];
  }
};

/** The font, words and frame last used, checked. */
const readPreview = (): { font: string | null; words: string; frame: FrameShape; hideOwn: boolean } => {
  try {
    const raw = JSON.parse(read(PREVIEW_KEY) ?? 'null') as { font?: unknown; words?: unknown; frame?: unknown; hideOwn?: unknown } | null;
    return {
      font: typeof raw?.font === 'string' && raw.font && raw.font.length <= 80 ? raw.font : null,
      words: typeof raw?.words === 'string' ? raw.words.slice(0, MOST_WORDS_TEXT) : '',
      frame: SHAPES.find(shape => shape === raw?.frame) ?? 'wide',
      hideOwn: raw?.hideOwn === true,
    };
  } catch {
    return { font: null, words: '', frame: 'wide', hideOwn: false };
  }
};

/** The server's word on the stars: every look's count and, signed in, the caller's own. Null when it can't say. */
const askStars = async (send?: { on: boolean; keys: string[] }): Promise<StarsAnswer | null> => {
  try {
    const res = await fetch(STARS_URL, send ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(send) } : { cache: 'no-store' });
    return res.ok ? parseStarsAnswer(await res.json()) : null;
  } catch {
    return null;
  }
};

/** The page's own keys in the link; any other key stays as it is. */
const writeLink = (s: Pick<State, 'kind' | 'q' | 'group' | 'starredOnly' | 'open'>) => {
  const params = new URLSearchParams(window.location.search);
  const put = (key: string, value: string | undefined | null | false) => (value ? params.set(key, value) : params.delete(key));
  put('tab', s.kind !== 'effect' && s.kind);
  put('q', s.q.trim());
  put('group', s.group[s.kind]);
  put('starred', s.starredOnly && '1');
  put('open', s.open);
  // a link from the page as it was (a style for the whole song) is read once, then gone
  params.delete('style');
  const query = params.toString();
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
};

let cardsLoading = false;

export const useSelector = create<State>((set, get) => {
  /** Sets, then keeps the link in step. */
  const setLinked = (patch: Partial<State>) => {
    set(patch);
    writeLink(get());
  };
  const setCart = (cart: Cart) => {
    if (cart === get().cart) return;
    set({ cart });
    store(CART_KEY, cart);
  };
  const savePreview = () => store(PREVIEW_KEY, { font: get().font, words: get().words, frame: get().frame, hideOwn: get().hideOwn });
  const setSettings = (settings: AllValues) => {
    if (settings === get().settings) return;
    set({ settings });
    store(SETTINGS_KEY, settings);
  };
  const setWaiting = (waiting: Waiting) => {
    set({ waiting });
    store(STARS_WAITING_KEY, waiting);
  };
  /** The list is put in order by the stars as they are now. */
  const rank = () => {
    const { counts, stars, counted } = get();
    const order: Record<string, number> = {};
    for (const key of new Set([...Object.keys(counts), ...stars])) {
      const score = starScore(key, counts, stars, counted);
      if (score > 0) order[key] = score;
    }
    set({ order });
  };

  /** How many stars each look has, and for a signed-in member their own: what waited in this browser is sent first. */
  let starsTouched = 0;
  const loadStars = async () => {
    const touched = starsTouched;
    let answer = await askStars();
    if (!answer) return; // the counts are unknown: the stars of this browser are all there is
    let sent = true;
    if (answer.mine) {
      const { waiting } = get();
      const mine = answer.mine;
      const batches = [
        { on: true, keys: waiting.on.filter(key => byKey.has(key) && !mine.includes(key)) },
        { on: false, keys: waiting.off.filter(key => mine.includes(key)) },
      ];
      for (const batch of batches) {
        if (!batch.keys.length) continue;
        const next = await askStars(batch);
        if (next?.mine) answer = next;
        else sent = false;
      }
    }
    const mine = answer.mine;
    if (mine && sent && touched === starsTouched) {
      // the account's stars are the stars now; a star on a mix of the person's own stays in this browser
      const stars = [...new Set([...mine.filter(key => byKey.has(key)), ...get().stars.filter(key => !byKey.has(key))])];
      set({ stars, counts: answer.counts, counted: mine, signedIn: true });
      store(STARS_KEY, stars);
      setWaiting(NOTHING_WAITING);
    } else set({ counts: answer.counts, counted: mine ?? [], signedIn: !!mine });
    rank();
  };

  /** The server's word on the shared font mixes, after a read, a save or a delete. Null when it can't say, else an error's own words. */
  const askMixes = async (init?: RequestInit, query = ''): Promise<MixesAnswer | string | null> => {
    try {
      const res = await fetch(`${MIXES_URL}${query}`, init ?? { cache: 'no-store' });
      const body = (await res.json().catch(() => null)) as unknown;
      if (res.ok) return parseMixesAnswer(body);
      const error = (body as { error?: unknown } | null)?.error;
      return typeof error === 'string' && error ? error : null;
    } catch {
      return null;
    }
  };
  const takeMixes = (answer: MixesAnswer) => set({ cloud: answer.mixes, can: answer.can, cantShare: answer.can.create ? null : (answer.why ?? null) });
  const loadMixes = async () => {
    const answer = await askMixes();
    if (answer && typeof answer !== 'string') takeMixes(answer);
  };

  const loadCards = async () => {
    const { engine } = get();
    if (!engine || cardsLoading || get().cards) return;
    cardsLoading = true;
    try {
      set({ cards: await compilePreview(engine, CARDS_INPUT), cardsError: null });
    } catch (e) {
      set({ cards: null, cardsError: e instanceof Error ? e.message : String(e) });
    } finally {
      cardsLoading = false;
    }
  };

  return {
    phase: 'idle',
    error: null,
    engine: null,
    cards: null,
    cardsError: null,
    kind: 'effect',
    q: '',
    group: {},
    starredOnly: false,
    font: null,
    words: '',
    frame: 'wide',
    hideOwn: false,
    settings: {},
    stars: [],
    counts: {},
    counted: [],
    signedIn: null,
    waiting: NOTHING_WAITING,
    order: {},
    cart: EMPTY_CART,
    mixes: [],
    cloud: [],
    can: { create: false, deleteAny: false },
    cantShare: null,
    previewing: false,
    open: null,

    init: async () => {
      if (get().phase !== 'idle') return;
      if (REPO_AVAILABLE) {
        // lets a check in the browser read and set the page's state
        (window as unknown as { __typokinetics?: object }).__typokinetics = { store: useSelector, live: liveCounts };
      }
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      // a link to a style, from the page as it was: its look opens
      const style = params.get('style');
      // a look that was renamed, or moved to another tab, is read by its key now
      const now = keysNow(CATALOG);
      const link = params.get('open');
      const asked = (link && now(link)) ?? (style && /^[a-z][a-z0-9-]*$/.test(style) ? (['effect', 'sentence', 'layout'] as const).map(kind => `${kind}/${style}`).find(key => byKey.has(key)) : null);
      const mixes = readMixes();
      const cart = parseCart(read(CART_KEY), now);
      // a shared mix is not known yet: its link is kept, and it opens once the list has come
      const open = asked && (byKey.has(asked) || lookIn(asked, mixes, cart, []) || asked.startsWith('fonts/')) ? asked : null;
      const kind = isKind(tab) ? tab : open ? (open.split('/')[0] as LookKind) : 'effect';
      const group = params.get('group');
      const stars = parseStars(read(STARS_KEY), now);
      set({
        phase: 'loading',
        kind,
        q: params.get('q')?.slice(0, 200) ?? '',
        group: group && CATALOG[kind].some(look => look.group === group) ? { [kind]: group } : {},
        starredOnly: params.get('starred') === '1',
        open,
        stars,
        waiting: parseWaiting(read(STARS_WAITING_KEY), stars),
        settings: parseSettings(read(SETTINGS_KEY), now),
        cart,
        mixes,
        ...readPreview(),
      });
      rank();
      writeLink(get());
      void loadStars();
      void loadMixes();
      if (REPO_AVAILABLE && params.get('engine') !== 'site') set({ engine: repoSource, phase: 'ready' });
      else {
        const index = await loadEngineIndex();
        if (index) set({ engine: hostedSource(index), phase: 'ready' });
        else set({ engine: null, phase: 'error', error: NO_ENGINE });
      }
      void loadCards();
    },

    setKind: kind => {
      set({ previewing: false });
      setLinked({ kind });
      rank();
    },
    // a search is for the list: the open look closes
    setQ: q => setLinked({ q, open: null }),
    setGroup: group => setLinked({ group: { ...get().group, [get().kind]: group } }),
    setStarredOnly: starredOnly => setLinked({ starredOnly }),
    setFont: font => {
      set({ font });
      savePreview();
    },
    setWords: words => {
      set({ words: words.slice(0, MOST_WORDS_TEXT) });
      savePreview();
    },
    setFrame: frame => {
      set({ frame });
      savePreview();
    },
    setHideOwn: hideOwn => {
      set({ hideOwn });
      savePreview();
    },
    resetLook: key => {
      setSettings(resetValues(get().settings, key));
      set({ font: null, frame: 'wide' });
      savePreview();
    },
    setSetting: (look, name, value) => setSettings(setValue(get().settings, look, name, value)),
    resetSettings: (key, names) => setSettings(resetValues(get().settings, key, names)),
    star: key => {
      const on = !get().stars.includes(key);
      const stars = toggleStar(get().stars, key);
      starsTouched++;
      set({ stars });
      store(STARS_KEY, stars);
      // a mix of the person's own is not on the shelf: its star stays in this browser
      if (!byKey.has(key)) return;
      if (!get().signedIn) return setWaiting(waitingAfter(get().waiting, key, on));
      // signed in: it counts at once, and the account is told
      const before = { counts: get().counts, counted: get().counted };
      const wasCounted = before.counted.includes(key);
      if (on !== wasCounted)
        set({
          counts: { ...before.counts, [key]: Math.max(0, (before.counts[key] ?? 0) + (on ? 1 : -1)) },
          counted: on ? [...before.counted, key] : before.counted.filter(one => one !== key),
        });
      void askStars({ on, keys: [key] }).then(answer => {
        if (answer?.mine) set({ counts: answer.counts, counted: answer.mine });
        else {
          // not saved: the count goes back, and the star waits for the next visit
          set(before);
          setWaiting(waitingAfter(get().waiting, key, on));
        }
      });
    },
    add: look => setCart(addToCart(get().cart, look)),
    remove: key => setCart(removeFromCart(get().cart, key)),
    note: (key, text) => setCart(setItemNote(get().cart, key, text)),
    useOn: (key, on) => setCart(setItemOn(get().cart, key, on)),
    cartNote: text => setCart(setCartNote(get().cart, text)),
    emptyCart: () => setCart(EMPTY_CART),
    saveMix: mix => {
      if (!get().mixes.some(other => other.id === mix.id)) {
        const mixes = [mix, ...get().mixes].slice(0, MOST_MIXES);
        set({ mixes });
        store(MIXES_KEY, mixes);
      }
      return fontLook(mix);
    },
    deleteMix: id => {
      const mixes = get().mixes.filter(mix => mix.id !== id);
      const key = `fonts/${id}`;
      const stars = get().stars.filter(star => star !== key);
      set({ mixes, stars });
      store(MIXES_KEY, mixes);
      store(STARS_KEY, stars);
      setSettings(resetValues(get().settings, key));
      if (get().open === key && !get().cart.items.some(item => item.key === key)) setLinked({ open: null });
    },
    shareMix: async mix => {
      const answer = await askMixes({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: mix.kind, faces: mix.faces, ...(mix.custom ? {} : { name: mix.name }) }) });
      if (!answer || typeof answer === 'string') return answer ?? 'It could not be saved just now. Try again in a moment.';
      takeMixes(answer);
      return null;
    },
    unshareMix: async id => {
      const answer = await askMixes({ method: 'DELETE' }, `?id=${encodeURIComponent(id)}`);
      if (!answer || typeof answer === 'string') return answer ?? 'It could not be deleted just now. Try again in a moment.';
      takeMixes(answer);
      const key = `fonts/${id}`;
      if (get().open === key && !lookIn(key, get().mixes, get().cart, answer.mixes)) setLinked({ open: null });
      return null;
    },
    setPreviewing: previewing => {
      set({ previewing });
      if (previewing) setLinked({ open: null });
    },
    // a look opens on its own tab (one opened from the cart may be of another kind), in place of a preview
    openLook: open => {
      const kind = open?.split('/')[0] ?? null;
      const moved = isKind(kind) && kind !== get().kind;
      if (open) set({ previewing: false });
      setLinked(moved ? { open, kind } : { open });
      if (moved) rank();
    },
  };
});

/** A mix a member saved for everyone, as a look. */
const sharedLook = (mix: CloudMix): Look => fontLook({ ...mixOf(mix), by: mix.by });

/** A look by its key: from the shelf, a font mix the person built, one a member saved for everyone, or one that only the cart still has. */
const lookIn = (key: string, mixes: FontMix[], cart: Cart, cloud: CloudMix[]): Look | undefined => {
  const look = byKey.get(key);
  if (look) return look;
  const own = mixes.find(mix => `fonts/${mix.id}` === key);
  if (own) return fontLook(own);
  const shared = cloud.find(mix => `fonts/${mix.id}` === key);
  if (shared) return sharedLook(shared);
  const kept = cart.items.find(item => item.key === key)?.mix;
  return kept ? fontLook(kept) : undefined;
};

/** A look by its key, as the page has it now. */
export const useLook = (key: string | null): Look | undefined => {
  const mixes = useSelector(s => s.mixes);
  const cart = useSelector(s => s.cart);
  const cloud = useSelector(s => s.cloud);
  return useMemo(() => (key ? lookIn(key, mixes, cart, cloud) : undefined), [key, mixes, cart, cloud]);
};

/** The same, outside a component. */
export const lookNow = (key: string): Look | undefined => lookIn(key, useSelector.getState().mixes, useSelector.getState().cart, useSelector.getState().cloud);

/** The saved mix a look is, when a member saved it for everyone. */
export const useSharedMix = (key: string): CloudMix | undefined => useSelector(s => s.cloud.find(mix => `fonts/${mix.id}` === key));

/** The looks of a tab: the shelf's; among the font mixes, the person's own first, then the ones members saved for everyone. */
export function useTabLooks(kind: LookKind): Look[] {
  const mixes = useSelector(s => s.mixes);
  const cloud = useSelector(s => s.cloud);
  return useMemo(() => {
    if (kind !== 'fonts') return CATALOG[kind];
    // a mix the person kept and also saved for everyone shows once, as the shared one
    const shared = new Set(cloud.map(mix => mix.id));
    return [...mixes.filter(mix => !shared.has(mix.id)).map(fontLook), ...cloud.map(sharedLook), ...CATALOG.fonts];
  }, [kind, mixes, cloud]);
}

/** The open tab's looks, and the ones the search, the filter word and Starred leave, the most starred first. */
export function useShownLooks(): { looks: Look[]; shown: Look[] } {
  const kind = useSelector(s => s.kind);
  const q = useSelector(s => s.q);
  const group = useSelector(s => s.group[s.kind]);
  const starredOnly = useSelector(s => s.starredOnly);
  const stars = useSelector(s => s.stars);
  const order = useSelector(s => s.order);
  const hidden = useSelector(s => s.hideOwn && !!s.font);
  const looks = useTabLooks(kind);
  const shown = useMemo(
    () => byStars(findLooks(looks, { q, group, starred: starredOnly ? new Set(stars) : undefined }), key => order[key] ?? 0).filter(look => !(hidden && ownLettering(look))),
    [looks, q, group, starredOnly, stars, order, hidden],
  );
  return { looks, shown };
}

/** A style that draws its own lettering: it can't be shown in the font the page is tried in. */
export const ownLettering = (look: Look): boolean => !!look.style && !takesFont(look);

/** How many stars a look shows: everyone's count, and the person's own star when it is not counted yet. */
export const useStarCount = (key: string): number => useSelector(s => starScore(key, s.counts, s.stars, s.counted));
