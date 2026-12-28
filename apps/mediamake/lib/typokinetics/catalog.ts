/**
 * Everything the Typokinetics page offers, as looks of three kinds: word effects (the shelf's styles
 * whose star is how a word moves or what it is made of), layouts (the plain layouts, then the shelf's
 * styles whose star is their layout) and font mixes. Each look carries the prompt that goes into the
 * cart: what an AI needs to read to build it.
 */
import { FONT_MIXES, fontMixPrompt, KIND_LABEL, type FontMix } from './font-mixes';
import { LAYOUTS, STYLED_RULES } from './layouts';
import type { ShelfCard } from './shelf';
import type { StyleRef } from './types';

export type LookKind = 'effect' | 'layout' | 'fonts';

export const KINDS: { kind: LookKind; label: string; one: string; line: string }[] = [
  { kind: 'effect', label: 'Word effects', one: 'word effect', line: 'How a word arrives, what it does while it is on screen and what it is made of.' },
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
  /** A word effect made for one word at a time: the Word effects tab can show only these. */
  wordByWord?: boolean;
  /**
   * Its picture is drawn a word a screen (the style itself sets whole lines): its sample lines are cut into words,
   * each word as it is ('plain') or marked as a hero word ('hero': the style's effect is its hero word's).
   */
  aWordAScreen?: 'plain' | 'hero';
};

export const keyOf = (kind: LookKind, id: string) => `${kind}/${id}`;

/* ---------- From the shelf's styles ---------- */

/** What a style leads with, as the Word effects tab names it. */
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
 * Styles that set whole lines but are shown, and meant to be picked, as a word-by-word effect: their
 * sample lines are cut into words. 'hero': the effect is what the style does to a hero word, so every
 * word is marked as one.
 */
export const A_WORD_A_SCREEN: Record<string, 'plain' | 'hero'> = {
  'boiling-block': 'plain',
  'comet-streak': 'hero',
  'letter-scatter': 'plain',
};

/** The tag every word-by-word effect carries, so a search finds them too. */
export const WORD_BY_WORD = 'word by word';

/**
 * Made for one word at a time: it shows a single word (or its letters) a screen, in the middle. Other
 * effects can be used word by word too; these were designed that way, or are shown that way here.
 */
const isWordByWord = (card: ShelfCard): boolean =>
  card.id in A_WORD_A_SCREEN || (listOf(card.traits?.layout).includes('one word centred') && ['word', 'letter'].includes(listOf(card.traits?.unit)[0]));

/** A card's trait words as lines of a prompt: only the groups it has, each under a plain name. */
const traitLines = (card: ShelfCard, groups: [string, string][]): string[] =>
  groups.flatMap(([group, label]) => {
    const words = listOf(card.traits?.[group]).filter(word => word !== 'none');
    return words.length ? [`${label}: ${words.join(', ')}.`] : [];
  });

const styleTags = (card: ShelfCard) => [...new Set([...(card.tags ?? []), ...Object.values(card.traits ?? {}).flatMap(listOf), ...(card.suits ?? [])])];

const fontPathsOf = (card: ShelfCard) => (card.options ?? []).filter(option => option.type === 'font').map(option => option.name);

const effectPrompt = (card: ShelfCard): string =>
  [
    `Word effect: ${card.name} (the MediaMake typokinetic style \`${card.id}\`; \`mm typo show ${card.id}\` prints its card and options).`,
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
    'Take the word effect from this style: how a word arrives, what it does while it is on screen, how it leaves and what it is made of. Its own layout and fonts are not part of this pick unless my note says so.',
    ...(card.id in A_WORD_A_SCREEN
      ? ['Use it one word at a time: a single word a screen, each replaced by the next, every word given this effect. The style itself can set whole lines; that is not this pick.']
      : isWordByWord(card)
        ? ['It is made for one word at a time: a single word a screen, each replaced by the next.']
        : []),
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

const styleLook = (card: ShelfCard, kind: 'effect' | 'layout'): Look => {
  const byWord = kind === 'effect' && isWordByWord(card);
  return {
    key: keyOf(kind, card.id),
    kind,
    id: card.id,
    name: card.name,
    about: card.about,
    group: kind === 'layout' ? STYLED : (LEAD[leadOf(card)] ?? 'Other'),
    tags: byWord ? [...styleTags(card), WORD_BY_WORD] : styleTags(card),
    prompt: kind === 'layout' ? styledLayoutPrompt(card) : effectPrompt(card),
    style: card.id,
    fontPaths: fontPathsOf(card),
    ...(byWord && { wordByWord: true }),
    ...(byWord && card.id in A_WORD_A_SCREEN && { aWordAScreen: A_WORD_A_SCREEN[card.id] }),
  };
};

/* ---------- The three lists ---------- */

/** The shelf's styles whose star is not their layout. */
export const effectLooks = (cards: ShelfCard[]): Look[] => cards.filter(card => leadOf(card) !== 'layout').map(card => styleLook(card, 'effect'));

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

/** The Font mixes tab's word for a mix the person built. */
export const MY_OWN = 'My own';

export const fontLook = (mix: FontMix): Look => ({
  key: keyOf('fonts', mix.id),
  kind: 'fonts',
  id: mix.id,
  name: mix.name,
  about: mix.about,
  group: mix.custom ? MY_OWN : KIND_LABEL[mix.kind],
  tags: [...mix.tags, ...mix.faces.map(face => face.family)],
  prompt: `Font mix: ${mix.name}.\n${fontMixPrompt(mix)}`,
  mix,
});

export const fontLooks = (): Look[] => FONT_MIXES.map(fontLook);

/** Every look, by kind. */
export const catalogOf = (cards: ShelfCard[]): Record<LookKind, Look[]> => ({
  effect: effectLooks(cards),
  layout: layoutLooks(cards),
  fonts: fontLooks(),
});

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
  ...Object.values(KIND_LABEL),
];

/** The filter words of a list, each with how many looks it has. */
export const groupsOf = (looks: Look[]): { group: string; count: number }[] => {
  const counts = new Map<string, number>();
  for (const look of looks) counts.set(look.group, (counts.get(look.group) ?? 0) + 1);
  const place = (group: string) => (GROUP_ORDER.includes(group) ? GROUP_ORDER.indexOf(group) : GROUP_ORDER.length);
  return [...counts].map(([group, count]) => ({ group, count })).sort((a, b) => place(a.group) - place(b.group) || a.group.localeCompare(b.group));
};

export type Find = { q?: string; group?: string; starred?: ReadonlySet<string>; wordByWord?: boolean };

/** The looks that have every word of the search (in the name, the line about it, a tag or the filter word), in the filter's group, starred when asked, made for one word at a time when asked. */
export const findLooks = (looks: Look[], find: Find): Look[] => {
  const words = (find.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return looks.filter(look => {
    if (find.group && look.group !== find.group) return false;
    if (find.starred && !find.starred.has(look.key)) return false;
    if (find.wordByWord && !look.wordByWord) return false;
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

/**
 * The style as a score names it: its id, or its id with options. `changed` are the settings a person
 * changed, by option name (a dotted name is a path); with a font, every one of the style's font
 * options is set to it.
 */
export const styleRef = (look: Look, family: string | null, changed: Record<string, unknown> = {}): StyleRef => {
  if (!look.style) throw new Error(`${look.key} is not drawn by a style`);
  const fonts = family ? (look.fontPaths ?? []) : [];
  if (!fonts.length && !Object.keys(changed).length) return look.style;
  const options = Object.entries(changed).reduce<Record<string, unknown>>((all, [path, value]) => setPath(all, path, value), {});
  return [look.style, fonts.reduce((all, path) => setPath(all, path, family), options)];
};
