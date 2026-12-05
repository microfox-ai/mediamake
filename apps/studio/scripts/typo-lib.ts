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

/** The icon font's outlines for `chars` (only those it has), and the ones it lacks. */
export const buildIcons = (file: string, chars: Iterable<string>): { font: GlyphFont; missing: string[] } => outlineFont(file, chars);

/** Whether a font has any basic Latin letter: one with none (an emoji font) is an icon font. */
export const hasLatin = (file: string): boolean =>
  Object.keys(outlineFont(file, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz').font.glyphs).length > 0;

/**
 * Fonts whose open licence their own file doesn't state, by file name, with where the licence is published:
 * - NanumBrushScript-Regular.ttf: google/fonts, ofl/nanumbrushscript (METADATA.pb: license "OFL"; OFL.txt: SIL Open
 *   Font License 1.1); its name table carries only the copyright line.
 */
const LICENCE_BY_FILE: Record<string, 'OFL' | 'Apache-2.0'> = { 'NanumBrushScript-Regular.ttf': 'OFL' };

/** The characters of `chars` a font has no outline for. */
export const lacking = (font: GlyphFont, chars: string): string[] => [...chars].filter(c => !font.glyphs[c]);

/**
 * The open licence of a font file: the one its own name table states (its licence text or its licence link), else the
 * one published for it (LICENCE_BY_FILE): 'OFL' (SIL Open Font License 1.1) or 'Apache-2.0'; null when neither says.
 */
export const fontLicence = (file: string): 'OFL' | 'Apache-2.0' | null => {
  const names = opentype.loadSync(file).names as unknown as Record<string, Record<string, string> | undefined>;
  const said = ['license', 'licenseURL'].flatMap(k => Object.values(names[k] ?? {})).join(' ');
  if (/SIL Open Font License|scripts\.sil\.org\/OFL|openfontlicense\.org/i.test(said)) return 'OFL';
  if (/Apache License,? Version 2\.0|apache\.org\/licenses\/LICENSE-2\.0/i.test(said)) return 'Apache-2.0';
  return LICENCE_BY_FILE[path.basename(file)] ?? null;
};
