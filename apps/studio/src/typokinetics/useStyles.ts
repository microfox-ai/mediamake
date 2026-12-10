// The shelf's styles by id, loaded when a score names them. A render waits for them (delayRender), once per page:
// each browser tab Remotion renders in loads them for itself, and a style already loaded is there at once.
import { useEffect, useRef, useState } from 'react';
import { cancelRender, continueRender, delayRender } from 'remotion';
import { styleLoader } from './load';
import { LOADERS } from './registry';
import type { Typokinetic } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Styles = Record<string, Typokinetic<any>>;

const shelf = styleLoader(LOADERS);

/** The named styles, by id. An id the shelf lacks rejects, naming the shelf's ids. */
export const loadStyles: (ids: string[]) => Promise<Styles> = shelf.loadStyles;

/**
 * The named styles once they are loaded, else null; the render waits until they are. A load that fails stops the
 * render. The wait starts in the first render (not in an effect), so no frame is taken before it; every wait is
 * continued when its load ends, also after the scene is gone or its ids changed meanwhile.
 */
export const useStyles = (ids: string[]): Styles | null => {
  const key = ids.join('|');
  const [, setLoads] = useState(0);
  const [first] = useState(() => (shelf.loadedStyles(ids) ? null : delayRender(`typokinetics: ${key}`)));
  // the first render's wait, until an effect takes it
  const firstWait = useRef<number | null>(first);
  useEffect(() => {
    const taken = firstWait.current;
    firstWait.current = null;
    if (shelf.loadedStyles(ids)) {
      if (taken !== null) continueRender(taken);
      return;
    }
    const handle = taken ?? delayRender(`typokinetics: ${key}`);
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
