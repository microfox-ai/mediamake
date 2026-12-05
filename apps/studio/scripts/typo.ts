/**
 * typo: tools for the typokinetics shelf (src/typokinetics).
 *
 *   mm typo [list]                         one line a style
 *   mm typo show <id>                      a style's card in words, and where its folder is
 *   mm typo check                          what is wrong or missing on the shelf (exit 1 on a problem)
 *   mm typo index                          writes the shelf's list (list.ts) and its loaders (registry.ts) from the folders
 *   mm typo glyphs <id> --fonts=<folder>   outlines of a folder's fonts for a style
 *   mm typo sample <id> --project=<slug> --from=<seconds> [--seconds=9]
 *                                          a short sample of the style on a project, in out/<slug>/typo-sample/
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
import { spawnSync } from 'node:child_process';
import { FFMPEG, probeMedia } from './ff.ts';
import { DIRS } from './paths.ts';
import { BASIC_LATIN, buildGlyphs, buildIcons, checkShelf, fontLicence, hasLatin, lacking, readShelf, sampleFrames, styleFolders, writeShelfIndex } from './typo-lib.ts';
import type { GlyphFont } from '../src/mediamake/glyphs.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STYLES = path.join(ROOT, 'src', 'typokinetics');
const USAGE = [
  'Usage:',
  '  mm typo [list]',
  '  mm typo show <id>',
  '  mm typo check',
  '  mm typo index',
  '  mm typo glyphs <id> --fonts=<folder>',
  '  mm typo sample <id> --project=<slug> --from=<seconds> [--seconds=9]',
].join('\n');

const args = process.argv.slice(2);
const opt = (name: string) => args.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const [cmd, id] = args.filter(a => !a.startsWith('--'));
const fail = (message: string) => {
  console.error(message);
  process.exit(1);
};

const glyphs = async () => {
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
};

/** Cards in words: what a style is, how it works and what it needs. */
const show = (wanted: string | undefined) => {
  const found = readShelf(ROOT).find(s => s.card.id === wanted);
  if (!found) fail(`No style "${wanted ?? ''}" on the shelf. Styles: ${readShelf(ROOT).map(s => s.card.id).join(', ')}`);
  const { card, dir } = found!;
  const line = (label: string, value: string | string[] | undefined) => value?.length && console.log(`${label.padEnd(13)}${Array.isArray(value) ? value.join(', ') : value}`);
  console.log(`${card.name} (${card.id})`);
  console.log(card.about);
  console.log();
  line('from', card.from);
  line('skill', card.skill);
  line('suits', card.suits);
  line('needs', card.needs);
  line('tags', card.tags);
  line('parts', card.parts);
  line('scripts', card.scripts);
  for (const [group, value] of Object.entries(card.traits ?? {})) line(group, value);
  if (card.options?.length) {
    console.log('options');
    for (const o of card.options) console.log(`  ${o.name} = ${JSON.stringify(o.default)} (${o.type}${o.min !== undefined ? `, ${o.min} to ${o.max ?? '…'}` : ''})${o.about ? `: ${o.about}` : ''}`);
  }
  line('sample', card.sample?.video ?? 'none yet');
  for (const m of card.references?.made ?? []) line('made', m.url ? `${m.title} (${m.url})` : m.title);
  console.log();
  console.log(`${'folder'.padEnd(13)}${dir}`);
};

const list = () => {
  const shelf = readShelf(ROOT);
  const width = Math.max(...shelf.map(s => s.card.id.length));
  const nameWidth = Math.max(...shelf.map(s => s.card.name.length));
  for (const { card } of shelf)
    console.log(`${card.id.padEnd(width)}  ${card.name.padEnd(nameWidth)}  ${(card.suits?.join(', ') || '-').padEnd(24)}  ${card.sample?.video ? 'sample ✓' : 'no sample'}`);
};

const check = () => {
  const { errors, warnings } = checkShelf(ROOT);
  for (const e of errors) console.log(`error: ${e}`);
  for (const w of warnings) console.log(`warning: ${w}`);
  console.log(`${errors.length} error${errors.length === 1 ? '' : 's'}, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}`);
  process.exit(errors.length ? 1 : 0);
};

/** Writes list.ts and registry.ts from the style folders; a folder whose name starts with _ is left out. */
const index = () => {
  const changed = writeShelfIndex(ROOT);
  const ids = styleFolders(ROOT);
  console.log(changed.length ? `Wrote ${changed.map(f => `src/typokinetics/${f}`).join(' and ')}.` : 'list.ts and registry.ts were already up to date.');
  console.log(`${ids.length} style${ids.length === 1 ? '' : 's'}: ${ids.join(', ')}`);
};

/** Where a file goes without replacing an earlier one: the earlier files move to the next free v<n>/ folder first. */
const keepEarlier = (dir: string, names: string[]) => {
  const earlier = names.filter(n => fs.existsSync(path.join(dir, n)));
  if (!earlier.length) return;
  let n = 1;
  while (fs.existsSync(path.join(dir, `v${n}`))) n++;
  fs.mkdirSync(path.join(dir, `v${n}`));
  for (const name of earlier) fs.renameSync(path.join(dir, name), path.join(dir, `v${n}`, name));
  console.log(`Kept the earlier sample in ${path.join(dir, `v${n}`)}`);
};

const sample = () => {
  const slug = opt('project');
  const from = Number(opt('from'));
  const seconds = Number(opt('seconds') ?? 9);
  if (!id || !slug || opt('from') === undefined || !Number.isFinite(from) || !(seconds > 0)) fail(USAGE);
  if (!readShelf(ROOT).some(s => s.card.id === id)) fail(`No style "${id}" on the shelf.`);
  const manifestFile = path.join(DIRS.projects, slug!, 'manifest.json');
  if (!fs.existsSync(manifestFile)) fail(`No project "${slug}" with a manifest at ${manifestFile}. Run: mm prepare ${slug}`);
  const manifestFps = Number(JSON.parse(fs.readFileSync(manifestFile, 'utf8')).fps);
  const fps = manifestFps > 0 ? manifestFps : 30;
  const { from: a, to: b } = sampleFrames(from, seconds, fps);
  const render = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', path.join(ROOT, 'scripts', 'render.ts'), slug!, `--frames=${a}-${b}`], { cwd: ROOT, stdio: 'inherit' });
  if (render.status !== 0) fail(`The render failed (exit ${render.status}).`);
  const clip = path.join(DIRS.out, slug!, 'clips', `${slug}-${a}-${b}.mp4`);
  if (!fs.existsSync(clip)) fail(`The render did not make ${clip}.`);
  const dir = path.join(DIRS.out, slug!, 'typo-sample');
  const mp4 = path.join(dir, `${id}-sample.mp4`);
  const jpg = path.join(dir, `${id}-sample.jpg`);
  fs.mkdirSync(dir, { recursive: true });
  keepEarlier(dir, [path.basename(mp4), path.basename(jpg)]);
  // the smallest CRF that keeps the file under 4 MB
  const LIMIT = 4 * 1024 * 1024;
  let size = Infinity;
  for (const crf of [26, 28, 30, 32, 34, 36, 38, 40]) {
    const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-i', clip, '-vf', 'scale=960:-2', '-c:v', 'libx264', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', mp4], { encoding: 'utf8' });
    if (r.status !== 0) fail(`ffmpeg failed:\n${(r.stderr ?? '').trim().split('\n').slice(-6).join('\n')}`);
    size = fs.statSync(mp4).size;
    if (size < LIMIT) break;
  }
  if (size >= LIMIT) fail(`The sample is still ${(size / 1024 / 1024).toFixed(1)} MB at the lowest quality: try a shorter --seconds.`);
  const at = (probeMedia(mp4).duration * 0.6).toFixed(2);
  const still = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', at, '-i', mp4, '-frames:v', '1', '-q:v', '3', jpg], { encoding: 'utf8' });
  if (still.status !== 0) fail(`ffmpeg could not make the picture:\n${(still.stderr ?? '').trim()}`);
  console.log(mp4);
  console.log(jpg);
  console.log(`${(size / 1024 / 1024).toFixed(2)} MB, ${seconds} s from ${from} s. Nothing was uploaded.`);
};

switch (cmd ?? 'list') {
  case 'list': list(); break;
  case 'show': show(id); break;
  case 'check': check(); break;
  case 'index': index(); break;
  case 'glyphs': await glyphs(); break;
  case 'sample': sample(); break;
  default: fail(USAGE);
}
