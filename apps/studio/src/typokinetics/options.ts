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
