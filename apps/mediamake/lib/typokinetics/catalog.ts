/**
 * Everything the Typokinetics page offers, as looks of four kinds: word effects (the shelf's styles
 * shown one word at a time), sentence effects (the styles that set a phrase or a line), layouts (the
 * plain layouts, then the styles whose star is their layout) and font mixes. Each look carries the
 * prompt that goes into the cart: what an AI needs to read to build it.
 */
import { FONT_MIXES, fontMixPrompt, KIND_LABEL, type FontMix } from './font-mixes';
import { LAYOUTS, STYLED_RULES } from './layouts';
import type { ShelfCard } from './shelf';
import type { StyleRef } from './types';

export type LookKind = 'effect' | 'sentence' | 'layout' | 'fonts';

export const KINDS: { kind: LookKind; label: string; one: string; line: string }[] = [
  { kind: 'effect', label: 'Word effects', one: 'word effect', line: 'One word at a time: how a word arrives, what it does while it is on screen and what it is made of.' },
  { kind: 'sentence', label: 'Sentence effects', one: 'sentence effect', line: 'A phrase or a line at a time: how its words arrive together, what they do on screen and how they leave.' },
  { kind: 'layout', label: 'Layouts', one: 'layout', line: 'How the transcript is cut into shots, and where the words of a shot sit and how big they are.' },
  { kind: 'fonts', label: 'Font mixes', one: 'font mix', line: 'One font, a hero font with a normal one, or a group that changes from shot to shot.' },
];

export const kindOf = (kind: LookKind) => KINDS.find(k => k.kind === kind)!;

export type Look = {
  /** `<kind>/<id>`: what a star and a cart item name. */
  key: string;
  kind: LookKind;
  id: string;
  name: string;
  about: string;
  /** The tab's filter word. */
  group: string;
  tags: string[];
  /** What goes into the cart's prompt for this look. */
  prompt: string;
  /** A look drawn by one of the shelf's styles: its id there. */
  style?: string;
  /** That style's font options, as paths into its options; none when it draws its own lettering. */
  fontPaths?: string[];
  /** A plain layout: its id in LAYOUTS. */
  layout?: string;
  /** A font mix. */
  mix?: FontMix;
  /**
   * A word effect whose style sets whole lines: its picture is drawn a word a screen (its sample lines are cut into
   * words), each word as it is ('plain') or marked as a hero word ('hero': the style's effect is its hero word's).
   */
  aWordAScreen?: 'plain' | 'hero';
};

export const keyOf = (kind: LookKind, id: string) => `${kind}/${id}`;

/* ---------- From the shelf's styles ---------- */

/** What a style leads with, as the effects tabs name it. */
const LEAD: Record<string, string> = {
  enter: 'Entrance',
  sustain: 'On screen',
  exit: 'Exit',
  handover: 'Hand-over',
  material: 'Material',
  colour: 'Colour',
  letterforms: 'Lettering',
  graphics: 'Graphics',
  camera: 'Camera',
  'picture-interplay': 'With the picture',
  variety: 'Variety',
};

/** The Layouts tab's word for a layout drawn by a whole style. */
export const STYLED = 'Styled';

const listOf = (value: string | string[] | undefined): string[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

const leadOf = (card: ShelfCard) => listOf(card.traits?.lead)[0];

/**
 * Styles that are two looks: beside the word effect they are (their star is not their layout), their
 * layout is worth picking on its own.
 */
export const BOTH_TABS = ['boiling-block'];

/**
 * Styles that set whole lines but are also shown, and can be picked, as a word effect: their sample
 * lines are cut into words. 'hero': the effect is what the style does to a hero word, so every word is
 * marked as one.
 */
export const A_WORD_A_SCREEN: Record<string, 'plain' | 'hero'> = {
  'boiling-block': 'plain',
  'chant-glow': 'plain',
  'comet-streak': 'hero',
  decode: 'plain',
  'glyph-morph': 'plain',
  'letter-scatter': 'plain',
  'neon-sign': 'plain',
  'strike-impact': 'hero',
};

/** Of those, the ones that are a word effect only: the way they set a line is another look, or none. */
const WORD_ONLY = ['boiling-block', 'strike-impact'];

/** Made for one word at a time: the style shows a single word (or its letters) a screen, in the middle. */
const madeForWords = (card: ShelfCard): boolean => listOf(card.traits?.layout).includes('one word centred') && ['word', 'letter'].includes(listOf(card.traits?.unit)[0]);

/** A word effect: a style made for one word at a time, or one shown that way here. */
const isWordEffect = (card: ShelfCard): boolean => leadOf(card) !== 'layout' && (madeForWords(card) || card.id in A_WORD_A_SCREEN);

/** A sentence effect: a style that sets a phrase or a line, and is not a layout. */
const isSentenceEffect = (card: ShelfCard): boolean => leadOf(card) !== 'layout' && !madeForWords(card) && !WORD_ONLY.includes(card.id);

/** A card's trait words as lines of a prompt: only the groups it has, each under a plain name. */
const traitLines = (card: ShelfCard, groups: [string, string][]): string[] =>
  groups.flatMap(([group, label]) => {
    const words = listOf(card.traits?.[group]).filter(word => word !== 'none');
    return words.length ? [`${label}: ${words.join(', ')}.`] : [];
  });

const styleTags = (card: ShelfCard) => [...new Set([...(card.tags ?? []), ...Object.values(card.traits ?? {}).flatMap(listOf), ...(card.suits ?? [])])];

const fontPathsOf = (card: ShelfCard) => (card.options ?? []).filter(option => option.type === 'font').map(option => option.name);

const effectPrompt = (card: ShelfCard, kind: 'effect' | 'sentence'): string =>
  [
    `${kind === 'effect' ? 'Word effect' : 'Sentence effect'}: ${card.name} (the MediaMake typokinetic style \`${card.id}\`; \`mm typo show ${card.id}\` prints its card and options).`,
    card.about,
    ...traitLines(card, [
      ['unit', 'What appears at once'],
      ['enter', 'Words come on by'],
      ['sustain', 'While on screen'],
      ['exit', 'Words leave by'],
      ['handover', 'From one screen to the next'],
      ['material', 'Made of'],
      ['graphics', 'Graphics beside the words'],
      ['emphasis', 'Hero words stand out by'],
    ]),
    ...(kind === 'sentence'
      ? ['Take the effect from this style as it sets a phrase or a line: how its words arrive, what they do while they are on screen, how they leave and what they are made of. Its fonts are not part of this pick unless my note says so.']
      : [
          'Take the word effect from this style: how a word arrives, what it does while it is on screen, how it leaves and what it is made of. Its own layout and fonts are not part of this pick unless my note says so.',
          card.id in A_WORD_A_SCREEN
            ? 'Use it one word at a time: a single word a screen, each replaced by the next, every word given this effect. The style itself can set whole lines; that is not this pick.'
            : 'It is made for one word at a time: a single word a screen, each replaced by the next.',
        ]),
  ].join('\n');

const styledLayoutPrompt = (card: ShelfCard): string =>
  [
    `Layout: ${card.name} (the MediaMake typokinetic style \`${card.id}\`; \`mm typo show ${card.id}\` prints its card and options).`,
    card.about,
    ...traitLines(card, [
      ['unit', 'What appears at once'],
      ['build', 'Screens'],
      ['layout', 'Arrangement'],
      ['emphasis', 'Hero words stand out by'],
      ['picture', 'The picture'],
    ]),
    'Take the layout from this style: how the words are cut into shots, where they sit and how big they are. Its motion and material are not part of this pick unless my note says so.',
    // the rule written by hand, where the card can't say it all
    ...(STYLED_RULES[card.id] ? ['The rule in full:', STYLED_RULES[card.id]] : []),
  ].join('\n');

const styleLook = (card: ShelfCard, kind: 'effect' | 'sentence' | 'layout'): Look => ({
  key: keyOf(kind, card.id),
  kind,
  id: card.id,
  name: card.name,
  about: card.about,
  group: kind === 'layout' ? STYLED : (LEAD[leadOf(card)] ?? 'Other'),
  tags: styleTags(card),
  prompt: kind === 'layout' ? styledLayoutPrompt(card) : effectPrompt(card, kind),
  style: card.id,
  fontPaths: fontPathsOf(card),
  ...(kind === 'effect' && card.id in A_WORD_A_SCREEN && { aWordAScreen: A_WORD_A_SCREEN[card.id] }),
});

/* ---------- The four lists ---------- */

/** The word effects: the shelf's styles made for one word at a time, and the ones shown that way. */
export const effectLooks = (cards: ShelfCard[]): Look[] => cards.filter(isWordEffect).map(card => styleLook(card, 'effect'));

/** The sentence effects: the shelf's styles that set a phrase or a line (and whose star is not their layout). */
export const sentenceLooks = (cards: ShelfCard[]): Look[] => cards.filter(isSentenceEffect).map(card => styleLook(card, 'sentence'));

/** The plain layouts, then the shelf's styles whose star is their layout, and the ones that are a layout too. */
export const layoutLooks = (cards: ShelfCard[]): Look[] => [
  ...LAYOUTS.map(
    (layout): Look => ({
      key: keyOf('layout', layout.id),
      kind: 'layout',
      id: layout.id,
      name: layout.name,
      about: layout.about,
      group: layout.unit,
      tags: layout.tags,
      prompt: `Layout: ${layout.name}.\n${layout.prompt}`,
      layout: layout.id,
    }),
  ),
  ...cards.filter(card => leadOf(card) === 'layout' || BOTH_TABS.includes(card.id)).map(card => styleLook(card, 'layout')),
];

/** The Font mixes tab's words for a mix the person built, and for one a member saved for everyone. */
export const MY_OWN = 'My own';
export const SHARED = 'Shared by members';

export const fontLook = (mix: FontMix): Look => ({
  key: keyOf('fonts', mix.id),
  kind: 'fonts',
  id: mix.id,
  name: mix.name,
  about: mix.by ? `${mix.about} Shared by ${mix.by}.` : mix.about,
  group: mix.custom ? MY_OWN : mix.by ? SHARED : KIND_LABEL[mix.kind],
  tags: [...mix.tags, ...mix.faces.map(face => face.family), ...(mix.by ? [mix.by] : [])],
  prompt: `Font mix: ${mix.name}.\n${fontMixPrompt(mix)}`,
  mix,
});

export const fontLooks = (): Look[] => FONT_MIXES.map(fontLook);

/** Every look, by kind. */
export const catalogOf = (cards: ShelfCard[]): Record<LookKind, Look[]> => ({
  effect: effectLooks(cards),
  sentence: sentenceLooks(cards),
  layout: layoutLooks(cards),
  fonts: fontLooks(),
});

/* ---------- Keys that moved ---------- */

/** Looks that were renamed: the key a star or a cart item may still hold, and the look's key now. */
const RENAMED: Record<string, string> = {
  'layout/strike-impact': 'layout/bottom-impact',
  'effect/racing-metal': 'effect/strike-impact',
};

/**
 * Reads a stored key as the page has the looks now: a renamed look by its new key, and an effect that
 * is a sentence effect now (and no word effect) by its key there. A key the page has is kept as it is.
 */
export const keysNow = (catalog: Record<LookKind, Look[]>): ((key: string) => string) => {
  const has = new Set(Object.values(catalog).flatMap(looks => looks.map(look => look.key)));
  return key => {
    const renamed = RENAMED[key] ?? key;
    if (has.has(renamed)) return renamed;
    const [kind, id] = renamed.split('/');
    return kind === 'effect' && has.has(keyOf('sentence', id)) ? keyOf('sentence', id) : renamed;
  };
};

/** The keys a look was stored under before, for a count that must find them too. */
export const keysBefore = (catalog: Record<LookKind, Look[]>): ((key: string) => string[]) => {
  const now = keysNow(catalog);
  const has = new Set(Object.values(catalog).flatMap(looks => looks.map(look => look.key)));
  return key => {
    const [kind, id] = key.split('/');
    const olds = [...Object.keys(RENAMED).filter(old => RENAMED[old] === key), ...(kind === 'sentence' && !has.has(keyOf('effect', id)) ? [keyOf('effect', id)] : [])];
    return olds.filter(old => now(old) === key);
  };
};

/* ---------- Finding ---------- */

/** The order the filter words show in; a word not listed goes last, by name. */
const GROUP_ORDER = [
  ...Object.values(LEAD),
  'One word',
  'A few words',
  'A line',
  'A block',
  STYLED,
  'My own',
  SHARED,
  ...Object.values(KIND_LABEL),
];

/** The filter words of a list, each with how many looks it has. */
export const groupsOf = (looks: Look[]): { group: string; count: number }[] => {
  const counts = new Map<string, number>();
  for (const look of looks) counts.set(look.group, (counts.get(look.group) ?? 0) + 1);
  const place = (group: string) => (GROUP_ORDER.includes(group) ? GROUP_ORDER.indexOf(group) : GROUP_ORDER.length);
  return [...counts].map(([group, count]) => ({ group, count })).sort((a, b) => place(a.group) - place(b.group) || a.group.localeCompare(b.group));
};

export type Find = { q?: string; group?: string; starred?: ReadonlySet<string> };

/** The looks that have every word of the search (in the name, the line about it, a tag or the filter word), in the filter's group, starred when asked. */
export const findLooks = (looks: Look[], find: Find): Look[] => {
  const words = (find.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return looks.filter(look => {
    if (find.group && look.group !== find.group) return false;
    if (find.starred && !find.starred.has(look.key)) return false;
    if (!words.length) return true;
    const text = [look.name, look.about, look.group, look.id, ...look.tags].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
};

/* ---------- Drawing a style in another font ---------- */

/** `value` set at a dotted path of a plain object, without changing what was there. */
const setPath = (options: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> => {
  const [head, ...rest] = path.split('.');
  if (!rest.length) return { ...options, [head]: value };
  const inner = options[head];
  return { ...options, [head]: setPath(inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : {}, rest.join('.'), value) };
};

/** Whether a look drawn by a style can be drawn in another font: one that draws its own lettering can't. */
export const takesFont = (look: Look): boolean => !!look.fontPaths?.length;

/** The two faces a font mix gives a style: its hero face, and the face of every other word. */
export type Faces = { hero: string; normal: string };

/** The faces of a mix as a style takes them: one font is both, a pair is hero then normal, a group gives its first two. */
export const facesOf = (mix: FontMix): Faces => ({ hero: mix.faces[0].family, normal: (mix.kind === 'single' ? mix.faces[0] : (mix.faces[1] ?? mix.faces[0])).family });

/** Whether a style's font option is its hero word's: named for a hero, a big or an accent face. */
const heroPath = (path: string): boolean => /hero|big|accent|key|title/i.test(path);

/**
 * The style as a score names it: its id, or its id with options. `changed` are the settings a person
 * changed, by option name (a dotted name is a path). With a font, every one of the style's font
 * options is set to it; with a mix's two faces, its hero option gets the hero face and the others the
 * normal one (a style with one font option gets the hero face when it sets one word at a time).
 */
export const styleRef = (look: Look, family: string | Faces | null, changed: Record<string, unknown> = {}): StyleRef => {
  if (!look.style) throw new Error(`${look.key} is not drawn by a style`);
  const fonts = family ? (look.fontPaths ?? []) : [];
  if (!fonts.length && !Object.keys(changed).length) return look.style;
  const options = Object.entries(changed).reduce<Record<string, unknown>>((all, [path, value]) => setPath(all, path, value), {});
  const faceOf = (path: string): string => (typeof family === 'string' ? family : heroPath(path) || (fonts.length === 1 && look.kind === 'effect') ? family!.hero : family!.normal);
  return [look.style, fonts.reduce((all, path) => setPath(all, path, faceOf(path)), options)];
};
