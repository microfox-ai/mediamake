/**
 * Google Fonts by name, loaded once per page: `loadGoogleFont('Racing Sans One')` (the family) or
 * `loadGoogleFont('RacingSansOne', { weight: '900' })` (the import name). It gives the CSS family at once and `ready`,
 * which settles when the font is there (or could not be loaded: then the browser's fallback is drawn). A name that is
 * not a Google font is taken to be installed already, and is ready at once.
 *
 * With no options every style and weight of the family loads; with options, one style (default normal) and one weight
 * (the one asked for when the family has it, else 400, else its first).
 */
import { getAvailableFonts } from '@remotion/google-fonts';

export type GoogleFontOptions = { weight?: string; style?: 'normal' | 'italic' };
export type GoogleFont = { family: string; ready: Promise<void> };

const loads = new Map<string, GoogleFont>();

export const loadGoogleFont = (name: string, opts?: GoogleFontOptions): GoogleFont => {
  const key = opts ? `${name}|${opts.style ?? 'normal'}|${opts.weight ?? ''}` : name;
  let font = loads.get(key);
  if (!font) {
    const entry = getAvailableFonts().find(f => f.fontFamily === name || f.importName === name);
    const ready: Promise<void> = entry
      ? entry
          .load()
          .then(mod => {
            const info = mod.getInfo();
            const subsets = info.subsets.includes('latin') ? ['latin'] : info.subsets.slice(0, 1);
            if (!opts) return mod.loadFont(undefined, { subsets, ignoreTooManyRequestsWarning: true }).waitUntilDone();
            const style = opts.style ?? 'normal';
            const weights = Object.keys((info.fonts as Record<string, Record<string, unknown> | undefined>)[style] ?? {});
            const w = opts.weight && weights.includes(opts.weight) ? opts.weight : weights.includes('400') ? '400' : weights[0];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            return (mod.loadFont as any)(style, { weights: [w], subsets, ignoreTooManyRequestsWarning: true }).waitUntilDone();
          })
          .then(
            () => undefined,
            () => undefined,
          )
      : Promise.resolve();
    font = { family: entry?.fontFamily ?? name, ready };
    loads.set(key, font);
  }
  return font;
};
