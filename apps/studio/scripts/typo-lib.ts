// The typokinetics shelf's tools (mm typo): what the command does, without its arguments, so it can be tested.
import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';
import type { GlyphFont } from '../src/mediamake/glyphs.ts';
import { parseCard, type Card, type Traits } from '../src/typokinetics/card.ts';
import { partOf } from '../src/typokinetics/sections.ts';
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

export type ShelfCard = { card: Card; dir: string };

const shelfDir = (studio: string) => path.join(studio, 'src', 'typokinetics');

/** The folders of the shelf that hold a card.json, sorted by name. */
const styleFolders = (studio: string): string[] =>
  fs.existsSync(shelfDir(studio))
    ? fs
        .readdirSync(shelfDir(studio), { withFileTypes: true })
        .filter(e => e.isDirectory() && fs.existsSync(path.join(shelfDir(studio), e.name, 'card.json')))
        .map(e => e.name)
        .sort()
    : [];

const readTraits = (studio: string): Traits => JSON.parse(fs.readFileSync(path.join(shelfDir(studio), 'traits.json'), 'utf8'));

const readCard = (studio: string, folder: string, traits: Traits): Card => {
  const dir = path.join(shelfDir(studio), folder);
  try {
    return parseCard(JSON.parse(fs.readFileSync(path.join(dir, 'card.json'), 'utf8')), traits);
  } catch (e) {
    throw new Error(`${folder}/card.json: ${(e as Error).message}`);
  }
};

/** Every style on the shelf with its parsed card; throws naming the folder when a card is bad. */
export const readShelf = (studio: string): ShelfCard[] => {
  const traits = readTraits(studio);
  return styleFolders(studio).map(folder => ({ card: readCard(studio, folder, traits), dir: path.join(shelfDir(studio), folder) }));
};

/** The ids in list.ts, read as text so a folder that is not this checkout can be checked. */
const listedIds = (studio: string): string[] => {
  const text = fs.readFileSync(path.join(shelfDir(studio), 'list.ts'), 'utf8');
  const body = /TYPOKINETIC_IDS\s*=\s*\[([^\]]*)\]/.exec(text)?.[1] ?? '';
  return [...body.matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
};

/** The source files of a style's folder (.ts and .tsx, at any depth). */
const sourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(e.name) ? [full] : [];
  });

/** The modules a file imports or re-exports from, leaving out `import type` (types are erased). */
const importedModules = (text: string): string[] =>
  [...text.matchAll(/^\s*(import|export)(\s+type)?\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm)].filter(m => !m[2]).map(m => m[3]);

/** Whether a style may import this module (see the shelf's import rule in the style guide). */
const importAllowed = (id: string, spec: string): boolean =>
  spec === 'react' ||
  spec === 'remotion' ||
  spec.startsWith('@remotion/') ||
  spec === '@mediamake/engine' ||
  spec.startsWith('./') ||
  /^\.\.\/\.\.\/kit(\/|$)/.test(spec) ||
  /^\.\.\/[^/]+$/.test(spec) ||
  (id === 'kinetic' && spec === '../../mediamake/KineticLyrics');

/** Problems (errors) and gaps (warnings) of the shelf: what a style needs to be listed and used. */
export const checkShelf = (studio: string): { errors: string[]; warnings: string[] } => {
  const errors: string[] = [];
  const warnings: string[] = [];
  const traits = readTraits(studio);
  const listed = listedIds(studio);
  const folders = styleFolders(studio);
  for (const id of listed) if (!folders.includes(id)) errors.push(`${id} is on the list (list.ts) but has no folder with a card.json`);
  for (const folder of folders) {
    const dir = path.join(shelfDir(studio), folder);
    if (!listed.includes(folder)) errors.push(`${folder} is not on the list (list.ts): add it to TYPOKINETIC_IDS`);
    let card: Card | null = null;
    try {
      card = readCard(studio, folder, traits);
    } catch (e) {
      errors.push((e as Error).message);
    }
    if (card && card.id !== folder) errors.push(`${folder}/card.json: the id is "${card.id}", it must be the folder's name "${folder}"`);
    const index = path.join(dir, 'index.tsx');
    if (!fs.existsSync(index)) errors.push(`${folder}: no index.tsx`);
    else if (card && partOf(folder, 'heroEffect', [card]) && !fs.readFileSync(index, 'utf8').includes('heroEffect'))
      errors.push(`${folder}/card.json lists the part heroEffect, but its index.tsx never mentions heroEffect: add it to the style's parts`);
    if (!fs.existsSync(path.join(dir, 'sample.json'))) errors.push(`${folder}: no sample.json`);
    for (const file of sourceFiles(dir))
      for (const spec of importedModules(fs.readFileSync(file, 'utf8')))
        if (!importAllowed(folder, spec)) errors.push(`${folder}/${path.relative(dir, file)} imports ${spec}: a style may import only react, remotion, @remotion/*, the kit, its own folder and the shelf's top-level files`);
    const hasFonts = fs.readdirSync(dir).some(f => f === 'glyphs.json' || /\.(ttf|otf|woff2?)$/i.test(f));
    if (hasFonts && !fs.existsSync(path.join(dir, 'LICENSES.md'))) errors.push(`${folder}: has font outlines or font files but no LICENSES.md`);
    if (card && !card.sample?.video) warnings.push(`${folder}: no sample video in its card`);
    if (card && !card.suits?.length) warnings.push(`${folder}: no "suits" in its card`);
  }
  return { errors, warnings };
};

/** The frames of a sample that starts `fromSeconds` into the song and lasts `seconds` (both ends included). */
export const sampleFrames = (fromSeconds: number, seconds: number, fps: number): { from: number; to: number } => {
  const from = Math.round(fromSeconds * fps);
  return { from, to: from + Math.round(seconds * fps) - 1 };
};
