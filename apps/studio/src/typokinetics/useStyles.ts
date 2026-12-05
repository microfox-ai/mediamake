// The shelf's styles by id, loaded when a score names them. A render waits for them (delayRender), once per page:
// each browser tab Remotion renders in loads them for itself, and a style already loaded is there at once.
import { useEffect, useState } from 'react';
import { cancelRender, continueRender, delayRender } from 'remotion';
import { styleLoader } from './load';
import { LOADERS } from './registry';
import type { Typokinetic } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Styles = Record<string, Typokinetic<any>>;

const shelf = styleLoader(LOADERS);

/** The named styles, by id. An id the shelf lacks rejects, naming the shelf's ids. */
export const loadStyles: (ids: string[]) => Promise<Styles> = shelf.loadStyles;

/** The named styles once they are loaded, else null; the render waits until they are. A load that fails stops the render. */
export const useStyles = (ids: string[]): Styles | null => {
  const key = ids.join('|');
  const [, setLoads] = useState(0);
  useEffect(() => {
    if (shelf.loadedStyles(ids)) return;
    const handle = delayRender(`typokinetics: ${key}`);
    let live = true;
    shelf.loadStyles(ids).then(
      () => {
        if (live) setLoads(n => n + 1);
        continueRender(handle);
      },
      e => cancelRender(e),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return shelf.loadedStyles(ids);
};
