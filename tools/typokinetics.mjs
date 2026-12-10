/**
 * The typography shelf as one built file.
 *
 *   node tools/typokinetics.mjs index [--quiet]    write <repo>/typokinetics.json
 *   node tools/typokinetics.mjs engine [--quiet]   write apps/mediamake/public/engine/
 *   node tools/typokinetics.mjs references --from=<study folder> [--sources=<folder>]
 *                                                  write apps/mediamake/lib/typokinetics/references.json
 *
 * Every style on the shelf is a folder of apps/studio/src/typokinetics with a card.json. This reads
 * them all (and traits.json) into typokinetics.json, which the Typokinetics page imports
 * (apps/mediamake/lib/typokinetics/shelf.ts). The file is built, never committed. A folder whose name
 * starts with _ is a template, not a style. A card's sample is left out: the page has no sample videos.
 * `mm typo check` in the studio checks the rest of each card.
 *
 * `engine` copies the studio's engine files (every .ts, .tsx and .json under src/ and catalog/, never a
 * test, node_modules, a dot-folder or a dot-file, and engine.json) to public/engine/<id>/ and lists them in public/engine/index.json, so the site
 * serves them and the page needs no folder picked. The id is a hash of the files: the same engine keeps
 * every browser's cache. The folder is built, never committed. The studio's generated files (its
 * mediamake presets, which the kinetic style imports) are built first (`mm sync-presets`), and the
 * command stops, naming the file, when one is still missing: the site would serve a style that can't load.
 *
 * `references` writes the reference study's records (notes/all.json of the study folder) as
 * references.json, which IS committed (a build machine has no study folder): run it by hand when the
 * study or the shelf changes. A style rebuilds the motion, never the clip, so the notes' own words never
 * go in: a record keeps only its id, its group, its unit and lead when they are the shelf's own words,
 * its tags that are the shelf's own tags or trait words, and `pin`, only when a <clip>.source.json under
 * --sources names the clip's own page (an https address that is not a search). Nothing is guessed, and
 * a record that would hold anything else stops the build.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
      // a dot-folder or a dot-file is a tool's own (src/mediamake/.presets.inputs.json), never the engine's
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) walk(next);
      } else if (entry.isFile() && !entry.name.startsWith('.') && /\.(tsx?|json)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) found.push(next);
    }
  };
  if (fs.existsSync(path.join(dir, folder))) walk(folder);
  return found;
};

/** What stops the engine's build when a generated file it needs (`needs`, relative to the studio) is missing. */
export const missingGenerated = file => `${file} is missing from the studio, so a style that uses it would not load on the site: run mm sync-presets in apps/studio, then build the engine again.`;

/**
 * The engine's files of a studio folder, copied to <outDir>/<id>/ with <outDir>/index.json beside.
 * The folders of other ids in outDir are removed. A file of `needs` missing stops it, before anything is written.
 */
export const buildEngine = (studioDir, outDir, { needs = [] } = {}) => {
  const missing = needs.find(file => !fs.existsSync(path.join(studioDir, ...file.split('/'))));
  if (missing) throw new Error(missingGenerated(missing));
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

/* ---------- The reference study ---------- */

export const REFERENCES_SCHEMA = 'mediamake.typokinetics-references/v1';
/** Every key a record in references.json may have. */
export const REFERENCE_KEYS = ['id', 'group', 'unit', 'lead', 'tags', 'pin'];
/** What no string in references.json may hold: a quote, an @, an upper-case letter. */
export const REFERENCE_UNSAFE = /['"`\u2018\u2019\u201c\u201d@]|\p{Lu}/u;

const SAFE_NAME = /^[a-z0-9_][a-z0-9_-]*$/;
const listOf = value => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/** The shelf's own words a reference's tags may be: its cards' tags and trait words, lower-case. */
export const referenceVocabulary = shelf =>
  new Set(shelf.styles.flatMap(card => [...(card.tags ?? []), ...Object.values(card.traits ?? {}).flatMap(listOf)]).map(word => String(word).trim().toLowerCase()).filter(Boolean));

/** A clip's own page in a source file: its https pageUrl, unless that is a search page. */
export const pageOfSource = source => {
  const page = source && typeof source === 'object' ? source.pageUrl : undefined;
  if (typeof page !== 'string') return undefined;
  try {
    const url = new URL(page);
    if (url.protocol !== 'https:' || /\/search(\/|$)/i.test(url.pathname) || url.searchParams.has('q')) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
};

/** [clip name without .source.json and its extension, its page] for every source file under dir. */
const sourcesIn = dir => {
  const found = [];
  const walk = folder => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && entry.name.endsWith('.source.json')) {
        let page;
        try {
          page = pageOfSource(readJson(file));
        } catch {
          page = undefined;
        }
        if (page) found.push([entry.name.slice(0, -'.source.json'.length).replace(/\.[a-z0-9]+$/i, ''), page]);
      }
    }
  };
  walk(dir);
  return found;
};

/** Stops the build when a record holds a key, a value or a word references.json may not. */
export const checkReference = (record, shelf, vocabulary = referenceVocabulary(shelf)) => {
  const name = `reference ${JSON.stringify(record?.id)}`;
  const extra = Object.keys(record).filter(key => !REFERENCE_KEYS.includes(key));
  if (extra.length) throw new Error(`${name} has keys that may not be written: ${extra.join(', ')}`);
  if (typeof record.id !== 'string' || !SAFE_NAME.test(record.id)) throw new Error(`${name} has no safe id`);
  if (typeof record.group !== 'string' || !SAFE_NAME.test(record.group)) throw new Error(`${name} has no safe group`);
  if (record.unit !== undefined && !shelf.traits.unit?.includes(record.unit)) throw new Error(`${name}: unit "${record.unit}" is not a shelf word`);
  if (record.lead !== undefined && !shelf.traits.lead?.includes(record.lead)) throw new Error(`${name}: lead "${record.lead}" is not a shelf word`);
  if (!Array.isArray(record.tags) || record.tags.some(tag => !vocabulary.has(tag))) throw new Error(`${name} has a tag outside the shelf's words`);
  if (record.pin !== undefined && (typeof record.pin !== 'string' || pageOfSource({ pageUrl: record.pin }) !== record.pin)) throw new Error(`${name} has a pin that is not a page's https address`);
  const strings = [record.id, record.group, record.unit, record.lead, record.pin, ...record.tags].filter(value => value !== undefined);
  const bad = strings.find(value => REFERENCE_UNSAFE.test(value));
  if (bad !== undefined) throw new Error(`${name} holds a quote, an @ or a capital: ${bad}`);
  return record;
};

/**
 * The study's records as references.json holds them, checked against the shelf (`buildShelf`). Tags
 * given as one string are taken as none; a unit or lead outside the shelf's words is left out.
 */
export const buildReferences = (studyDir, shelf, sourcesDir) => {
  const notes = readJson(path.join(studyDir, 'notes', 'all.json'));
  if (!Array.isArray(notes)) throw new Error(`${path.join(studyDir, 'notes', 'all.json')} is not a list of records`);
  const vocabulary = referenceVocabulary(shelf);
  const pages = sourcesDir ? sourcesIn(sourcesDir) : [];
  const records = notes.map((note, i) => {
    if (!note || typeof note.id !== 'string' || typeof note.group !== 'string') throw new Error(`record ${i} has no id or group`);
    const tags = Array.isArray(note.tags) ? [...new Set(note.tags.map(tag => String(tag).trim().toLowerCase()).filter(tag => vocabulary.has(tag)))] : [];
    const pin = pages.find(([clip]) => clip.startsWith(note.id))?.[1];
    const record = {
      id: note.id,
      group: note.group,
      ...(shelf.traits.unit?.includes(note.unit) && { unit: note.unit }),
      ...(shelf.traits.lead?.includes(note.lead) && { lead: note.lead }),
      tags,
      ...(pin && { pin }),
    };
    return checkReference(record, shelf, vocabulary);
  });
  return { schema: REFERENCES_SCHEMA, records };
};

/** The file's text: one record a line, so a change reads as a change. */
export const referencesText = built => `{"schema":${JSON.stringify(built.schema)},"records":[\n${built.records.map(r => JSON.stringify(r)).join(',\n')}\n]}\n`;

const argOf = name => {
  const arg = process.argv.find(a => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3).replace(/^~(?=\/|$)/, process.env.HOME ?? '~') : undefined;
};

const references = () => {
  const from = argOf('from');
  if (!from) throw new Error('say where the study is: references --from=<folder>');
  const sources = argOf('sources');
  const shelf = buildShelf(path.join(ROOT, 'apps', 'studio'));
  const built = buildReferences(path.resolve(from), shelf, sources && path.resolve(sources));
  const out = path.join(ROOT, 'apps', 'mediamake', 'lib', 'typokinetics', 'references.json');
  fs.writeFileSync(out, referencesText(built));
  const linked = built.records.filter(r => r.pin).length;
  console.log(`references.json: ${built.records.length} records, ${linked} with a link`);
};

const index = () => {
  const shelf = buildShelf(path.join(ROOT, 'apps', 'studio'));
  fs.writeFileSync(path.join(ROOT, 'typokinetics.json'), JSON.stringify(shelf) + '\n');
  if (!process.argv.includes('--quiet')) console.log(`typokinetics.json: ${shelf.styles.length} styles`);
};

const engine = async () => {
  const studio = path.join(ROOT, 'apps', 'studio');
  // the studio's generated files, built now when missing or stale (the postinstall only tries, quietly)
  const generated = await import(pathToFileURL(path.join(studio, 'scripts', 'generated.mjs')).href);
  generated.ensurePresets(studio, { quiet: process.argv.includes('--quiet') });
  const built = buildEngine(studio, path.join(ROOT, 'apps', 'mediamake', 'public', 'engine'), { needs: generated.PRESETS_OUT });
  if (!process.argv.includes('--quiet')) console.log(`public/engine/${built.id}: ${built.files} files, ${(built.bytes / 1e6).toFixed(1)} MB`);
};

// a command (node tools/typokinetics.mjs index); importing this file runs nothing
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const failed = err => {
    console.error(`✖ ${err.message}`);
    process.exit(1);
  };
  try {
    // a promise, not a top-level await: the app's tests load this file through a CommonJS transform
    if (process.argv[2] === 'engine') engine().catch(failed);
    else if (process.argv[2] === 'references') references();
    else if (process.argv[2] !== 'index') {
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ''));
      process.exit(process.argv[2] ? 1 : 0);
    }
    else index();
  } catch (err) {
    failed(err);
  }
}
