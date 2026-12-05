// The one merge of a score's options over a style's defaults, for every style (a style's options.ts calls it).
// Pure, with no JSX.

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The defaults with the given options over them, one level deep: a field given replaces the default, except a field
 * whose default is an object and that is given as an object, which merges field by field (deeper objects replace).
 * A field given as undefined keeps the default; anything that is not an object gives the defaults.
 */
export const mergeOptions = <O extends object>(defaults: O, given: unknown): O => {
  const out: Record<string, unknown> = { ...(defaults as Record<string, unknown>) };
  if (!isObject(given)) return out as O;
  for (const [key, value] of Object.entries(given)) {
    if (value === undefined) continue;
    const base = (defaults as Record<string, unknown>)[key];
    out[key] = isObject(base) && isObject(value) ? { ...base, ...value } : value;
  }
  return out as O;
};

/** Whether `value` is of the same kind as `like`: a finite number for a number, an array for an array, and so on. */
const sameKind = (value: unknown, like: unknown): boolean =>
  typeof like === 'number'
    ? typeof value === 'number' && Number.isFinite(value)
    : Array.isArray(like)
      ? Array.isArray(value)
      : isObject(like)
        ? isObject(value)
        : typeof value === typeof like;

/**
 * Merged options as a plan can trust them: every field (and every field of a nested object, one level down) that is
 * not of its default's kind gives the default instead. A style's plan calls it first, so a wrong value in a score
 * draws the default look instead of throwing. A field the defaults lack, or whose default is undefined, is kept.
 * Choices (one of a list of words) and ranges are the style's own to check.
 */
export const likeDefaults = <O extends object>(defaults: O, options: unknown): O => {
  const merged = mergeOptions(defaults, options) as Record<string, unknown>;
  for (const [key, like] of Object.entries(defaults as Record<string, unknown>)) {
    if (like === undefined) continue;
    const value = merged[key];
    if (!sameKind(value, like)) merged[key] = like;
    else if (isObject(like))
      merged[key] = Object.fromEntries(Object.entries({ ...like, ...(value as object) }).map(([k, v]) => [k, like[k] === undefined || sameKind(v, like[k]) ? v : like[k]]));
  }
  return merged as O;
};
