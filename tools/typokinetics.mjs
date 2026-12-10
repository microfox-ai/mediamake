/**
 * The typography shelf as one built file.
 *
 *   node tools/typokinetics.mjs index [--quiet]    write <repo>/typokinetics.json
 *   node tools/typokinetics.mjs engine [--quiet]   write apps/mediamake/public/engine/
 *
 * Every style on the shelf is a folder of apps/studio/src/typokinetics with a card.json. This reads
 * them all (and traits.json) into typokinetics.json, which the Lyric Maker page imports
 * (apps/mediamake/lib/lyric-maker/shelf.ts). The file is built, never committed. A folder whose name
 * starts with _ is a template, not a style. A card's sample is left out: the page has no sample videos.
 * `mm typo check` in the studio checks the rest of each card.
 *
 * `engine` copies the studio's engine files (every .ts, .tsx and .json under src/ and catalog/, never a
 * test, and engine.json) to public/engine/<id>/ and lists them in public/engine/index.json, so the site
 * serves them and the page needs no folder picked. The id is a hash of the files: the same engine keeps
 * every browser's cache. The folder is built, never committed.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCHEMA = 'mediamake.typokinetics/v1';
export const ENGINE_SCHEMA = 'mediamake.engine-files/v1';

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

/** The shelf of a studio folder (apps/studio): its traits and its cards sorted by id. */
export const buildShelf = studioDir => {
  const root = path.join(studioDir, 'src', 'typokinetics');
  const traits = readJson(path.join(root, 'traits.json'));
  const folders = fs
    .readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('_') && fs.existsSync(path.join(root, entry.name, 'card.json')))
    .map(entry => entry.name);
  const styles = folders.map(folder => {
    const { sample: _sample, ...card } = readJson(path.join(root, folder, 'card.json'));
    for (const field of ['id', 'name', 'about']) {
      if (!card[field]) throw new Error(`${folder}/card.json has no ${field}`);
    }
    if (card.id !== folder) throw new Error(`${folder}/card.json has the id "${card.id}": it must be the folder's name`);
    return { ...card, scripts: card.scripts?.length ? card.scripts : ['latin'] };
  });
  styles.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { schema: SCHEMA, traits, styles };
};

/** Paths (forward slashes, relative to dir) of the engine files under dir/<folder>. */
const engineFilesIn = (dir, folder) => {
  const found = [];
  const walk = rel => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const next = `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) walk(next);
      } else if (entry.isFile() && /\.(tsx?|json)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) found.push(next);
    }
  };
  if (fs.existsSync(path.join(dir, folder))) walk(folder);
  return found;
};

/**
 * The engine's files of a studio folder, copied to <outDir>/<id>/ with <outDir>/index.json beside.
 * The folders of other ids in outDir are removed.
 */
export const buildEngine = (studioDir, outDir) => {
  const paths = [...engineFilesIn(studioDir, 'src'), ...engineFilesIn(studioDir, 'catalog')];
  if (fs.existsSync(path.join(studioDir, 'engine.json'))) paths.push('engine.json');
  if (!paths.length) throw new Error(`no engine files found in ${studioDir}`);
  paths.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const hash = crypto.createHash('sha256');
  const contents = paths.map(file => fs.readFileSync(path.join(studioDir, file)));
  paths.forEach((file, i) => {
    hash.update(`${file}\0${contents[i].length}\0`);
    hash.update(contents[i]);
  });
  const id = hash.digest('hex').slice(0, 12);
  fs.mkdirSync(outDir, { recursive: true });
  for (const entry of fs.readdirSync(outDir, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== id) fs.rmSync(path.join(outDir, entry.name), { recursive: true, force: true });
  }
  const files = {};
  paths.forEach((file, i) => {
    const target = path.join(outDir, id, ...file.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents[i]);
    files[file] = contents[i].length;
  });
  const version = readJson(path.join(studioDir, 'engine.json')).version ?? '0.0.0';
  fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({ schema: ENGINE_SCHEMA, id, version, files }) + '\n');
  return { id, files: paths.length, bytes: contents.reduce((sum, c) => sum + c.length, 0) };
};

const index = () => {
  const shelf = buildShelf(path.join(ROOT, 'apps', 'studio'));
  fs.writeFileSync(path.join(ROOT, 'typokinetics.json'), JSON.stringify(shelf) + '\n');
  if (!process.argv.includes('--quiet')) console.log(`typokinetics.json: ${shelf.styles.length} styles`);
};

const engine = () => {
  const built = buildEngine(path.join(ROOT, 'apps', 'studio'), path.join(ROOT, 'apps', 'mediamake', 'public', 'engine'));
  if (!process.argv.includes('--quiet')) console.log(`public/engine/${built.id}: ${built.files} files, ${(built.bytes / 1e6).toFixed(1)} MB`);
};

// a command (node tools/typokinetics.mjs index); importing this file runs nothing
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    if (process.argv[2] === 'engine') engine();
    else if (process.argv[2] !== 'index') {
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ''));
      process.exit(process.argv[2] ? 1 : 0);
    }
    else index();
  } catch (err) {
    console.error(`✖ ${err.message}`);
    process.exit(1);
  }
}
