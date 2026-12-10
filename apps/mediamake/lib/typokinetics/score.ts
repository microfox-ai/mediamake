/**
 * The type score the Typokinetics page builds: which style plays where (a default, and one per section
 * label), each a style's id or its id with options. Pure: the page's store calls these.
 */
import type { CardOption, ShelfCard } from './shelf';
import type { Picked } from './transcript';
import type { StyleRef, TypeScore } from './types';

type Options = Record<string, unknown>;

const isObject = (value: unknown): value is Options => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The default's id while no style is picked yet: it is no style. */
export const NO_STYLE = '';

/** A style's id and its options (none for a bare id), or null for no style (none given, or the empty id). */
export const styleOf = (ref: StyleRef | undefined): { id: string; options: Options } | null => {
  if (ref === undefined) return null;
  const style = typeof ref === 'string' ? { id: ref, options: {} } : { id: ref[0], options: ref[1] ?? {} };
  return style.id === NO_STYLE ? null : style;
};

const refOf = (id: string, options: Options): StyleRef => (Object.keys(options).length ? [id, options] : id);

/** The section's style; null puts it back on the default's. The default always keeps one. Picking the style it has keeps its options. */
export const setStyle = (score: TypeScore, section: string, id: string | null): TypeScore => {
  if (id === null) {
    if (section === 'default') return score;
    const rest = { ...score };
    delete rest[section];
    return rest;
  }
  if (styleOf(score[section])?.id === id) return score;
  return { ...score, [section]: id };
};

const withPath = (options: Options, path: string[], value: unknown): Options => {
  const [head, ...rest] = path;
  if (!rest.length) return { ...options, [head]: value };
  const inner = isObject(options[head]) ? options[head] : {};
  return { ...options, [head]: withPath(inner, rest, value) };
};

/** One option of the section's style, by its dotted name ('comet.speed' → { comet: { speed } }). A section with no style of its own starts from the default's; with no style picked, nothing changes. */
export const setOption = (score: TypeScore, section: string, path: string, value: unknown): TypeScore => {
  const style = styleOf(score[section] ?? score.default);
  if (!style) return score;
  return { ...score, [section]: [style.id, withPath(style.options, path.split('.'), value)] };
};

/** An option's value in a style, by its dotted name; `fallback` (the card's default) when the style doesn't set it. */
export const optionValue = (ref: StyleRef | undefined, path: string, fallback: unknown): unknown => {
  let value: unknown = styleOf(ref)?.options;
  for (const key of path.split('.')) value = isObject(value) ? value[key] : undefined;
  return value === undefined ? fallback : value;
};

const withoutPath = (options: Options, path: string[]): Options => {
  const [head, ...rest] = path;
  if (!(head in options)) return options;
  const out = { ...options };
  if (!rest.length) delete out[head];
  else if (isObject(out[head])) {
    const inner = withoutPath(out[head], rest);
    if (Object.keys(inner).length) out[head] = inner;
    else delete out[head];
  }
  return out;
};

/** Takes one option out of the section's own style (back to the card's default): a group left empty goes, a style left with none is its bare id. */
export const unsetOption = (score: TypeScore, section: string, path: string): TypeScore => {
  const style = styleOf(score[section]);
  if (!style) return score;
  const options = withoutPath(style.options, path.split('.'));
  if (options === style.options) return score;
  return { ...score, [section]: refOf(style.id, options) };
};

/** A colour as the colour field writes it, or empty for the video's own. */
const COLOUR = /^(#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8}))?$/i;
/** A font's family name: letters, digits, spaces and a little punctuation. */
const FONT = /^[\p{L}\p{N} ,.'_-]{0,80}$/u;

/** Whether a value is one the card's option allows: the right type, inside its min and max, among its choices. */
export const allowed = (option: CardOption, value: unknown): boolean => {
  switch (option.type) {
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) && (option.min === undefined || value >= option.min) && (option.max === undefined || value <= option.max);
    case 'boolean':
      return typeof value === 'boolean';
    case 'choice':
      return typeof value === 'string' && (option.choices ?? []).includes(value);
    case 'colour':
      return typeof value === 'string' && COLOUR.test(value);
    case 'font':
      return typeof value === 'string' && FONT.test(value);
    case 'text':
      return typeof value === 'string' && value.length <= 500;
    default:
      return false;
  }
};

/**
 * A person's change to one option of the section's own style: only an option its card lists, with a value
 * it allows, and a value equal to the card's default is taken out rather than stored (as tidy would).
 */
export const changeOption = (score: TypeScore, section: string, card: ShelfCard, path: string, value: unknown): TypeScore => {
  const option = card.options?.find(o => o.name === path);
  if (!option || styleOf(score[section])?.id !== card.id || !allowed(option, value)) return score;
  return value === option.default ? unsetOption(score, section, path) : setOption(score, section, path, value);
};

/** Options without those equal to the card's defaults (compared by dotted name), and without groups left empty. */
/** Keys that would reach an object's prototype: never copied from a score, whoever wrote it (a link, a look, a hand-written type.json). */
const PROTO = new Set(['__proto__', 'constructor', 'prototype']);
const ownEntries = <T>(value: Record<string, T>): [string, T][] => Object.entries(value).filter(([key]) => !PROTO.has(key));

const withoutDefaults = (options: Options, defaults: Map<string, unknown>, prefix = ''): Options => {
  const out: Options = {};
  for (const [key, value] of ownEntries(options)) {
    const name = prefix + key;
    if (value === undefined) continue;
    if (isObject(value)) {
      const inner = withoutDefaults(value, defaults, `${name}.`);
      if (Object.keys(inner).length) out[key] = inner;
    } else if (!(defaults.has(name) && defaults.get(name) === value)) out[key] = value;
  }
  return out;
};

const same = (a: StyleRef | undefined, b: StyleRef | undefined) => JSON.stringify(a) === JSON.stringify(b);

/** The score as it is saved: no option equal to its card's default, no section the same as the default, [id, {}] as id. */
export const tidy = (score: TypeScore, cards: ShelfCard[]): TypeScore => {
  const tidyRef = (ref: StyleRef): StyleRef => {
    const style = styleOf(ref);
    if (!style) return ref; // no style picked: left as it is
    const card = cards.find(c => c.id === style.id);
    const defaults = new Map<string, unknown>((card?.options ?? []).map(option => [option.name, option.default]));
    return refOf(style.id, card ? withoutDefaults(style.options, defaults) : style.options);
  };
  const out: TypeScore = { default: tidyRef(score.default) };
  for (const [section, ref] of ownEntries(score)) {
    if (section === 'default' || ref === undefined) continue;
    const tidied = tidyRef(ref);
    if (!same(tidied, out.default)) out[section] = tidied;
  }
  return out;
};

/** A style's options as dotted names and their values ({ comet: { speed } } → ['comet.speed', speed]). */
const flat = (options: Options, prefix = ''): [string, unknown][] =>
  ownEntries(options).flatMap(([key, value]) => (isObject(value) ? flat(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value] as [string, unknown]]));

/**
 * The score the player is given, wherever it came from (the page, a project's type.json, a look, a link):
 * for a style on the shelf, an option its card does not list is dropped, and a value its card does not
 * allow falls back to the card's default (it is left out). A style the shelf lacks is left as it is: its
 * row says it is not on the shelf. What is stored is never this: the score as saved stays untouched.
 */
export const playable = (score: TypeScore, cards: ShelfCard[]): TypeScore => {
  const safeRef = (ref: StyleRef): StyleRef => {
    const style = styleOf(ref);
    const card = style && cards.find(c => c.id === style.id);
    if (!style || !card) return ref;
    let options: Options = {};
    for (const [name, value] of flat(style.options)) {
      const option = card.options?.find(o => o.name === name);
      if (option && allowed(option, value)) options = withPath(options, name.split('.'), value);
    }
    return refOf(style.id, options);
  };
  const out: TypeScore = { default: safeRef(score.default) };
  for (const [section, ref] of ownEntries(score)) if (section !== 'default' && ref !== undefined) out[section] = safeRef(ref);
  return out;
};

/**
 * A score from someone else (a share link, a look read from the Library) as the page takes it: a style
 * the shelf lacks becomes its bare id (its options would be text no card asked for), and a style on the
 * shelf keeps only the options its card declares, their values as saved. The one way such a score in.
 */
export const foreignScore = (score: TypeScore, cards: readonly ShelfCard[]): TypeScore => {
  const declaredRef = (ref: StyleRef): StyleRef => {
    const style = styleOf(ref);
    if (!style) return NO_STYLE;
    const card = cards.find(c => c.id === style.id);
    let options: Options = {};
    if (card) for (const [name, value] of flat(style.options)) if (card.options?.some(o => o.name === name)) options = withPath(options, name.split('.'), value);
    return refOf(style.id, options);
  };
  const out: TypeScore = { default: declaredRef(score.default) };
  for (const [section, ref] of ownEntries(score)) if (section !== 'default' && ref !== undefined) out[section] = declaredRef(ref);
  return out;
};

/** The styles the score names that the shelf lacks, each once. */
export const unknownStyles = (score: TypeScore, ids: readonly string[]): string[] => {
  const known = new Set(ids);
  const missing = Object.values(score)
    .map(ref => styleOf(ref)?.id)
    .filter((id): id is string => !!id && !known.has(id));
  return [...new Set(missing)];
};

/** What "Copy for Claude" copies: the score as JSON, then what to do with it. */
export const scoreText = (score: TypeScore, slug?: string): string =>
  '```json\n' +
  JSON.stringify({ type: score }, null, 2) +
  '\n```\n' +
  `Use this type score for ${slug ?? 'your project'}: add it as a \`type\` candidate in video/storyboard.ts and pick it (or set it on the TypeScore layer of a hand-built project).`;

/**
 * What "Copy for Claude" names after the score: a project only once it has landed (a link's ?project=
 * that hasn't opened is named nowhere), or a Library song by its own name, on one line; else nothing.
 */
export const namedFor = (picked: Picked, landed: boolean, songTitle?: string): string | undefined =>
  picked.kind === 'project' ? (landed ? picked.slug : undefined) : picked.kind === 'library' && songTitle ? `the Library song "${songTitle.replace(/\s+/g, ' ').trim()}"` : undefined;
