/**
 * What the log says about a font that is not drawn as asked, said once a page: a weight its family lacks, a font that
 * could not be loaded. Plain functions (no browser, no font list), so a node test reads them. Not part of the kit's
 * index: fonts.ts uses them.
 */

/** The weight a family is drawn in when `asked` is wanted: the one asked for when it has it, else 400, else its first. */
export const pickWeight = (weights: string[], asked?: string): string => (asked && weights.includes(asked) ? asked : weights.includes('400') ? '400' : weights[0]);

/** What the log says when a family lacks the weight asked for. */
export const missingWeightNote = (family: string, asked: string, style: string, drawn: string | undefined): string =>
  `font: "${family}" has no ${style} weight ${asked}; ${drawn ? `its weight ${drawn} is drawn instead` : `it has no ${style} style, so the browser's fallback face is drawn instead`}`;

/** What the log says when a font could not be loaded. */
export const failedFontNote = (family: string, weight: string | undefined, why: unknown): string =>
  `font: "${family}"${weight ? ` (weight ${weight})` : ''} could not be loaded; the browser's fallback face is drawn instead (${why instanceof Error ? why.message : String(why)})`;

const said = new Set<string>();
/** Says `note` in the log, once a page however often it comes up. */
export const sayOnce = (note: string): void => {
  if (said.has(note)) return;
  said.add(note);
  console.warn(note);
};

/** `loading`, settled whatever happens: a failure is said in the log once and the render goes on with the fallback face. */
export const settled = (family: string, weight: string | undefined, loading: Promise<unknown>): Promise<void> =>
  loading.then(
    () => undefined,
    (why: unknown) => sayOnce(failedFontNote(family, weight, why)),
  );
