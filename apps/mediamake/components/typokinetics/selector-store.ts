'use client';

import { useMemo } from 'react';
import { create } from 'zustand';
import { addToCart, CART_KEY, EMPTY_CART, parseCart, parseStars, removeFromCart, setCartNote, setItemNote, STARS_KEY, toggleStar, type Cart } from '@/lib/typokinetics/cart';
import { catalogOf, fontLook, KINDS, type Look, type LookKind } from '@/lib/typokinetics/catalog';
import { parseMix, type FontMix } from '@/lib/typokinetics/font-mixes';
import { hostedSource, loadEngineIndex } from '@/lib/typokinetics/hosted-source';
import { compilePreview, type Preview } from '@/lib/typokinetics/preview';
import { shelf } from '@/lib/typokinetics/shelf';
import type { PreviewInputJson } from '@/lib/typokinetics/types';
import { repoSource, type ProjectSource } from '@/lib/remotion-editor/source';
import { liveCounts } from './live-cards';

/*
 * State of the /typokinetics page: the kind of look being browsed (word effects, layouts, font mixes),
 * the search, the font and the words every look is drawn in, the stars, and the cart of looks with
 * their notes. Stars, the cart and the preview's font and words are kept in this browser. The link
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
  /** The font every look that can take one is drawn in; null for each look's own. */
  font: string | null;
  /** Words typed to see in every look; empty for each look's own sample lines. */
  words: string;

  stars: string[];
  cart: Cart;
  /** The font mixes the person built, newest first. */
  mixes: FontMix[];
  /** The look whose dialog is open. */
  open: string | null;

  init: () => Promise<void>;
  setKind: (kind: LookKind) => void;
  setQ: (q: string) => void;
  setGroup: (group: string | undefined) => void;
  setStarredOnly: (on: boolean) => void;
  setFont: (font: string | null) => void;
  setWords: (words: string) => void;
  star: (key: string) => void;
  add: (look: Look) => void;
  remove: (key: string) => void;
  note: (key: string, text: string) => void;
  cartNote: (text: string) => void;
  emptyCart: () => void;
  /** Keeps a font mix the person built (once), and gives its look. */
  saveMix: (mix: FontMix) => Look;
  /** Forgets one, with its star; the cart keeps its own copy. */
  deleteMix: (id: string) => void;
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

/** The font and words last used, checked. */
const readPreview = (): { font: string | null; words: string } => {
  try {
    const raw = JSON.parse(read(PREVIEW_KEY) ?? 'null') as { font?: unknown; words?: unknown } | null;
    return {
      font: typeof raw?.font === 'string' && raw.font && raw.font.length <= 80 ? raw.font : null,
      words: typeof raw?.words === 'string' ? raw.words.slice(0, MOST_WORDS_TEXT) : '',
    };
  } catch {
    return { font: null, words: '' };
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
  const savePreview = () => store(PREVIEW_KEY, { font: get().font, words: get().words });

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
    stars: [],
    cart: EMPTY_CART,
    mixes: [],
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
      const asked = params.get('open') ?? (style && /^[a-z][a-z0-9-]*$/.test(style) ? (['effect', 'layout'] as const).map(kind => `${kind}/${style}`).find(key => byKey.has(key)) : null);
      const mixes = readMixes();
      const cart = parseCart(read(CART_KEY));
      const open = asked && (byKey.has(asked) || lookIn(asked, mixes, cart)) ? asked : null;
      const kind = isKind(tab) ? tab : open ? (open.split('/')[0] as LookKind) : 'effect';
      const group = params.get('group');
      set({
        phase: 'loading',
        kind,
        q: params.get('q')?.slice(0, 200) ?? '',
        group: group && CATALOG[kind].some(look => look.group === group) ? { [kind]: group } : {},
        starredOnly: params.get('starred') === '1',
        open,
        stars: parseStars(read(STARS_KEY)),
        cart,
        mixes,
        ...readPreview(),
      });
      writeLink(get());
      if (REPO_AVAILABLE && params.get('engine') !== 'site') set({ engine: repoSource, phase: 'ready' });
      else {
        const index = await loadEngineIndex();
        if (index) set({ engine: hostedSource(index), phase: 'ready' });
        else set({ engine: null, phase: 'error', error: NO_ENGINE });
      }
      void loadCards();
    },

    setKind: kind => setLinked({ kind }),
    setQ: q => setLinked({ q }),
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
    star: key => {
      const stars = toggleStar(get().stars, key);
      set({ stars });
      store(STARS_KEY, stars);
    },
    add: look => setCart(addToCart(get().cart, look, get().font)),
    remove: key => setCart(removeFromCart(get().cart, key)),
    note: (key, text) => setCart(setItemNote(get().cart, key, text)),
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
      if (get().open === key && !get().cart.items.some(item => item.key === key)) setLinked({ open: null });
    },
    openLook: open => setLinked({ open }),
  };
});

/** A look by its key: from the shelf, a font mix the person built, or one that only the cart still has. */
const lookIn = (key: string, mixes: FontMix[], cart: Cart): Look | undefined => {
  const look = byKey.get(key);
  if (look) return look;
  const mix = mixes.find(own => `fonts/${own.id}` === key) ?? cart.items.find(item => item.key === key)?.mix;
  return mix ? fontLook(mix) : undefined;
};

/** A look by its key, as the page has it now. */
export const useLook = (key: string | null): Look | undefined => {
  const mixes = useSelector(s => s.mixes);
  const cart = useSelector(s => s.cart);
  return useMemo(() => (key ? lookIn(key, mixes, cart) : undefined), [key, mixes, cart]);
};

/** The same, outside a component. */
export const lookNow = (key: string): Look | undefined => lookIn(key, useSelector.getState().mixes, useSelector.getState().cart);
