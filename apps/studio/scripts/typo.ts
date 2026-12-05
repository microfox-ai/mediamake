/**
 * typo: tools for the typokinetics shelf (src/typokinetics).
 *
 *   mm typo glyphs <id> --fonts=<folder>
 *
 * glyphs: writes src/typokinetics/<id>/glyphs.json, the outlines of every font in <folder> for the basic Latin set
 * (A-Z a-z 0-9 and ' ? ! & - . ,), keyed by the font's file name, for a style that draws its letters as paths. Only
 * a font whose own file states an open licence (SIL Open Font License or Apache 2.0) is kept, and only one that has
 * the whole set; every other is named with the reason. The font files themselves never go in the repo.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASIC_LATIN, buildGlyphs, fontLicence, lacking } from './typo-lib.ts';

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
const kept: string[] = [];
const skipped: string[] = [];
for (const file of files) {
  const name = path.basename(file);
  const licence = fontLicence(file);
  if (!licence) {
    skipped.push(`${name}: its file states no open licence`);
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
const body = `${JSON.stringify(buildGlyphs(kept, BASIC_LATIN))}\n`;
fs.writeFileSync(target, body);
console.log(`${path.relative(process.cwd(), target)}: ${kept.length} font${kept.length === 1 ? '' : 's'} × ${BASIC_LATIN.length} characters, ${(body.length / 1024 / 1024).toFixed(2)} MB`);
for (const s of skipped) console.log(`  ⚠ left out ${s}`);
