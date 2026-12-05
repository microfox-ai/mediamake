// Loading styles by id, from a table of loaders (registry.ts has the shelf's: one `import()` a style), so a video
// fetches and runs only the styles its score names. Pure, with no JSX: node tests give their own loaders.
import type { Typokinetic } from './types.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyStyle = Typokinetic<any>;
export type StyleLoaders = Record<string, () => Promise<{ default: AnyStyle }>>;

/**
 * `loadStyles(ids)` loads each named style once per page and gives them by id; an id with no loader rejects, naming
 * the ids there are. `loadedStyles(ids)` gives them at once when every one is already loaded, else null.
 */
export const styleLoader = (loaders: StyleLoaders) => {
  const pending = new Map<string, Promise<AnyStyle>>();
  const loaded = new Map<string, AnyStyle>();

  const loadOne = (id: string): Promise<AnyStyle> => {
    let p = pending.get(id);
    if (!p) {
      p = loaders[id]().then(
        m => {
          loaded.set(id, m.default);
          return m.default;
        },
        e => {
          // a failed load is tried again by the next call
          pending.delete(id);
          throw e;
        },
      );
      pending.set(id, p);
    }
    return p;
  };

  const loadStyles = async (ids: string[]): Promise<Record<string, AnyStyle>> => {
    const wanted = [...new Set(ids)];
    const unknown = wanted.find(id => !Object.hasOwn(loaders, id));
    if (unknown !== undefined) throw new Error(`No typokinetic "${unknown}" on the shelf. There are: ${Object.keys(loaders).join(', ')}`);
    const styles = await Promise.all(wanted.map(loadOne));
    return Object.fromEntries(wanted.map((id, i) => [id, styles[i]]));
  };

  // the same ids give the same object, so a scene can keep work that depends on it
  const tables = new Map<string, Record<string, AnyStyle>>();
  const loadedStyles = (ids: string[]): Record<string, AnyStyle> | null => {
    const key = ids.join('|');
    let table = tables.get(key);
    if (!table && ids.every(id => loaded.has(id))) {
      table = Object.fromEntries(ids.map(id => [id, loaded.get(id)!]));
      tables.set(key, table);
    }
    return table ?? null;
  };

  return { loadStyles, loadedStyles };
};
