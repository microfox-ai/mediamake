/**
 * The type score the Lyric Maker page builds: which style plays where (a default, and one per section
 * label), each a style's id or its id with options. Pure: the page's store calls these.
 */
import type { ShelfCard } from './shelf';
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

/** Options without those equal to the card's defaults (compared by dotted name), and without groups left empty. */
const withoutDefaults = (options: Options, defaults: Map<string, unknown>, prefix = ''): Options => {
  const out: Options = {};
  for (const [key, value] of Object.entries(options)) {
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
  for (const [section, ref] of Object.entries(score)) {
    if (section === 'default' || ref === undefined) continue;
    const tidied = tidyRef(ref);
    if (!same(tidied, out.default)) out[section] = tidied;
  }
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
