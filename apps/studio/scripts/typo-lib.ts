// The typokinetics shelf's tools (mm typo): what the command does, without its arguments, so it can be tested.
import path from 'node:path';
import opentype from 'opentype.js';
import type { GlyphFont } from '../src/mediamake/glyphs.ts';
import { outlineFont } from './glyphs.ts';

/** The characters a style that draws outlines keeps for every font: letters, digits and a little punctuation. */
export const BASIC_LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789' + "'?!&-.,";

/** Each font's outlines for `chars`, keyed by its file name ("PermanentMarker-Regular.ttf"). */
export const buildGlyphs = (fontFiles: string[], chars: string): Record<string, GlyphFont> =>
  Object.fromEntries(fontFiles.map(file => [path.basename(file), outlineFont(file, new Set([...chars, '?'])).font]));

/** The characters of `chars` a font has no outline for. */
export const lacking = (font: GlyphFont, chars: string): string[] => [...chars].filter(c => !font.glyphs[c]);

/**
 * The open licence a font file states in its own name table (its licence text or its licence link): 'OFL' (SIL Open
 * Font License 1.1) or 'Apache-2.0'; null when the file doesn't say.
 */
export const fontLicence = (file: string): 'OFL' | 'Apache-2.0' | null => {
  const names = opentype.loadSync(file).names as unknown as Record<string, Record<string, string> | undefined>;
  const said = ['license', 'licenseURL'].flatMap(k => Object.values(names[k] ?? {})).join(' ');
  if (/SIL Open Font License|scripts\.sil\.org\/OFL|openfontlicense\.org/i.test(said)) return 'OFL';
  if (/Apache License,? Version 2\.0|apache\.org\/licenses\/LICENSE-2\.0/i.test(said)) return 'Apache-2.0';
  return null;
};
