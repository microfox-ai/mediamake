/**
 * The typography shelf as one built file.
 *
 *   node tools/typokinetics.mjs index [--quiet]   write <repo>/typokinetics.json
 *
 * Every style on the shelf is a folder of apps/studio/src/typokinetics with a card.json. This reads
 * them all (and traits.json) into typokinetics.json, which the Lyric Maker page imports
 * (apps/mediamake/lib/lyric-maker/shelf.ts). The file is built, never committed. A folder whose name
 * starts with _ is a template, not a style. A card's sample is left out: the page has no sample videos.
 * `mm typo check` in the studio checks the rest of each card.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCHEMA = 'mediamake.typokinetics/v1';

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

const index = () => {
  const shelf = buildShelf(path.join(ROOT, 'apps', 'studio'));
  fs.writeFileSync(path.join(ROOT, 'typokinetics.json'), JSON.stringify(shelf) + '\n');
  if (!process.argv.includes('--quiet')) console.log(`typokinetics.json: ${shelf.styles.length} styles`);
};

// a command (node tools/typokinetics.mjs index); importing this file runs nothing
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    if (process.argv[2] !== 'index') {
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ''));
      process.exit(process.argv[2] ? 1 : 0);
    }
    index();
  } catch (err) {
    console.error(`✖ ${err.message}`);
    process.exit(1);
  }
}
