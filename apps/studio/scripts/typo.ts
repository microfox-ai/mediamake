/**
 * typo: tools for the typokinetics shelf (src/typokinetics).
 *
 *   mm typo glyphs <id> --fonts=<folder>
 *
 * glyphs: writes src/typokinetics/<id>/glyphs.json, the outlines of every font in <folder> for the basic Latin set
 * (A-Z a-z 0-9 and ' ? ! & - . ,), keyed by the font's file name, for a style that draws its letters as paths. Only
 * a font with an open licence (SIL Open Font License or Apache 2.0) is kept, and only one that has the whole set;
 * every other is named with the reason. A font with no Latin letters (an emoji font) gives the style's icons instead:
 * the characters its styles.ts names in ICON_CHARS, kept as "icons". The font files themselves never go in the repo.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BASIC_LATIN, buildGlyphs, buildIcons, fontLicence, hasLatin, lacking } from './typo-lib.ts';
import type { GlyphFont } from '../src/mediamake/glyphs.ts';

const STYLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'typokinetics');
const USAGE = 'Usage: mm typo glyphs <id> --fonts=<folder>';

const args = process.argv.slice(2);
const opt = (name: string) => args.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const [cmd, id] = args.filter(a => !a.startsWith('--'));
const fail = (message: string) => {
  console.error(message);
  process.exit(1);
};

if (cmd !== 'glyphs') fail(USAGE);
if (!id || !/^[a-z][a-z0-9-]*$/.test(id)) fail(USAGE);
const style = path.join(STYLES, id);
if (!fs.existsSync(style)) fail(`No style folder at ${style}: make the style's folder first.`);
const given = opt('fonts');
if (!given) fail(USAGE);
// npm starts the script in the package; the folder is read from where mm was run
const folder = path.resolve(process.env.INIT_CWD ?? process.cwd(), given!.replace(/^~(?=$|\/)/, os.homedir()));
if (!fs.existsSync(folder)) fail(`No folder at ${folder}.`);

const files = fs
  .readdirSync(folder)
  .filter(f => /\.(ttf|otf)$/i.test(f))
  .sort()
  .map(f => path.join(folder, f));
// the characters the style's icons need, when it has any
const stylesFile = path.join(style, 'styles.ts');
const iconChars: string[] = fs.existsSync(stylesFile) ? ((await import(pathToFileURL(stylesFile).href)).ICON_CHARS ?? []) : [];

const kept: string[] = [];
const skipped: string[] = [];
let icons: { name: string; font: GlyphFont } | null = null;
for (const file of files) {
  const name = path.basename(file);
  const licence = fontLicence(file);
  if (!licence) {
    skipped.push(`${name}: no open licence is known for it`);
    continue;
  }
  if (!hasLatin(file)) {
    if (!iconChars.length) {
      skipped.push(`${name}: no Latin letters, and the style names no icons`);
      continue;
    }
    if (icons) fail(`Two fonts without Latin letters (${icons.name}, ${name}): keep one icon font in ${folder}.`);
    const { font, missing } = buildIcons(file, iconChars);
    icons = { name, font };
    console.log(`  ${name} (${licence}): ${Object.keys(font.glyphs).length} of ${iconChars.length} icons`);
    if (missing.length) skipped.push(`icons ${missing.join(' ')}: not in ${name} (they draw nothing)`);
    continue;
  }
  const missing = lacking(buildGlyphs([file], BASIC_LATIN)[name], BASIC_LATIN);
  if (missing.length) {
    skipped.push(`${name}: lacks ${missing.join(' ')}`);
    continue;
  }
  kept.push(file);
  console.log(`  ${name} (${licence})`);
}
if (!kept.length) fail(`No font in ${folder} to keep.`);

const target = path.join(style, 'glyphs.json');
const all: Record<string, GlyphFont> = buildGlyphs(kept, BASIC_LATIN);
if (icons) all.icons = icons.font;
const body = `${JSON.stringify(all)}\n`;
fs.writeFileSync(target, body);
console.log(`${path.relative(process.cwd(), target)}: ${kept.length} font${kept.length === 1 ? '' : 's'} × ${BASIC_LATIN.length} characters${icons ? `, ${Object.keys(icons.font.glyphs).length} icons` : ''}, ${(body.length / 1024 / 1024).toFixed(2)} MB`);
for (const s of skipped) console.log(`  ⚠ left out ${s}`);
