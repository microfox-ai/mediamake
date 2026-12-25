/**
 * What a person keeps on the Typokinetics page: the looks they starred, and the cart of looks they
 * added, each with a note on how they mean to use it. The cart ends as one prompt for an AI. Both live
 * in the browser's storage as JSON, so what is read back is checked. The font a look was tried in is
 * never part of the cart: fonts come from the font mixes in it.
 */
import { kindOf, KINDS, type Look, type LookKind } from './catalog';
import { parseMix, type FontMix } from './font-mixes';

export const CART_KEY = 'mediamake:typokinetics-cart';
export const STARS_KEY = 'mediamake:typokinetics-stars';

/** A cart holds at most this many looks, a note this many letters, and at most this many stars are kept. */
export const MOST_ITEMS = 40;
export const MOST_NOTE = 2000;
export const MOST_STARS = 500;

export type CartItem = {
  key: string;
  kind: LookKind;
  id: string;
  name: string;
  /** How the person means to use it. */
  note: string;
  /** Its prompt as it was when added: used when the shelf no longer has the look. */
  prompt: string;
  /** A font mix the person built themselves. */
  mix?: FontMix;
};

export type Cart = { items: CartItem[]; note: string };

export const EMPTY_CART: Cart = { items: [], note: '' };

const KEY = /^(effect|layout|fonts)\/[a-z][a-z0-9-]*$/;

export const inCart = (cart: Cart, key: string): boolean => cart.items.some(item => item.key === key);

/** The cart with the look added at the end; a look already in it, or one past the most a cart holds, changes nothing. */
export const addToCart = (cart: Cart, look: Look): Cart => {
  if (inCart(cart, look.key) || cart.items.length >= MOST_ITEMS) return cart;
  const item: CartItem = {
    key: look.key,
    kind: look.kind,
    id: look.id,
    name: look.name,
    note: '',
    prompt: look.prompt,
    ...(look.mix?.custom && { mix: look.mix }),
  };
  return { ...cart, items: [...cart.items, item] };
};

export const removeFromCart = (cart: Cart, key: string): Cart => ({ ...cart, items: cart.items.filter(item => item.key !== key) });

export const setItemNote = (cart: Cart, key: string, note: string): Cart => ({
  ...cart,
  items: cart.items.map(item => (item.key === key ? { ...item, note: note.slice(0, MOST_NOTE) } : item)),
});

export const setCartNote = (cart: Cart, note: string): Cart => ({ ...cart, note: note.slice(0, MOST_NOTE) });

/** A stored cart, checked: anything that isn't a cart item is left out. */
export const parseCart = (text: string | null): Cart => {
  if (!text) return EMPTY_CART;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return EMPTY_CART;
  }
  const stored = raw as { items?: unknown; note?: unknown } | null;
  if (!stored || typeof stored !== 'object' || !Array.isArray(stored.items)) return EMPTY_CART;
  const items: CartItem[] = [];
  for (const one of stored.items as Partial<CartItem>[]) {
    if (!one || typeof one.key !== 'string' || !KEY.test(one.key) || typeof one.name !== 'string' || typeof one.prompt !== 'string') continue;
    if (items.some(item => item.key === one.key)) continue;
    const [kind, id] = one.key.split('/') as [LookKind, string];
    const mix = one.mix ? parseMix(one.mix) : null;
    items.push({
      key: one.key,
      kind,
      id,
      name: one.name.slice(0, 200),
      note: typeof one.note === 'string' ? one.note.slice(0, MOST_NOTE) : '',
      prompt: one.prompt.slice(0, 8000),
      ...(mix && { mix }),
    });
    if (items.length >= MOST_ITEMS) break;
  }
  return { items, note: typeof stored.note === 'string' ? stored.note.slice(0, MOST_NOTE) : '' };
};

/** Stored stars, checked: the keys that are a look's. */
export const parseStars = (text: string | null): string[] => {
  if (!text) return [];
  try {
    const raw = JSON.parse(text) as unknown;
    return Array.isArray(raw) ? [...new Set(raw.filter((key): key is string => typeof key === 'string' && KEY.test(key)))].slice(0, MOST_STARS) : [];
  } catch {
    return [];
  }
};

/** The stars with this one added, or taken away when it was there. */
export const toggleStar = (stars: string[], key: string): string[] => (stars.includes(key) ? stars.filter(star => star !== key) : [...stars, key].slice(-MOST_STARS));

export const PAGE_URL = 'https://mediamake.microfox.app/typokinetics';

/**
 * The cart as one prompt: what the picks are for, then each kind's picks with the person's note first
 * and the look's own description after it, then the settings they changed on it, then the note on the
 * whole cart. `find` gives a look as the shelf has it now; a look it no longer has is said as it was
 * when added. `changed` gives a look's changed settings as lines (none when it is as it comes).
 */
export const cartPrompt = (cart: Cart, find: (key: string) => Look | undefined, changed: (look: Look) => string[] = () => []): string => {
  if (!cart.items.length) return '';
  const out: string[] = [
    '# Lyric typography: the look I want',
    '',
    `I picked these on MediaMake's Typokinetics page (${PAGE_URL}). Build the lyric type from them together: a word effect says how words move and what they are made of, a layout says how the transcript is cut into shots and where the words sit, a font mix says which faces to use. Where a note of mine disagrees with a description, my note wins.`,
    cart.items.some(item => item.kind === 'fonts')
      ? 'Fonts: use only the font mixes below. A font named inside a word effect or a layout is that style\'s own and is not my choice.'
      : 'Fonts: I picked no font mix. Choose fonts that suit the song, or ask me; a font named inside a word effect or a layout is that style\'s own and is not my choice.',
  ];
  for (const { kind, label } of KINDS) {
    const items = cart.items.filter(item => item.kind === kind);
    if (!items.length) continue;
    out.push('', `## ${label} (${items.length})`);
    if (items.length > 1) out.push('', `More than one ${kindOf(kind).one} is picked: my notes say where each goes. Where a note is missing, ask me before choosing.`);
    items.forEach((item, n) => {
      out.push('', `### ${n + 1}. ${item.name}`);
      if (item.note.trim()) out.push(`My note: ${item.note.trim()}`);
      const look = find(item.key);
      out.push('', look?.prompt ?? item.prompt);
      const lines = look ? changed(look) : [];
      if (lines.length) out.push('', 'Settings I changed on it (build it with these):', ...lines);
    });
  }
  if (cart.note.trim()) out.push('', '## My note on all of it', '', cart.note.trim());
  return `${out.join('\n')}\n`;
};
