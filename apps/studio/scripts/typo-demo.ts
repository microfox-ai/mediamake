// mm typo demo: a demo project for one style, a clone of a base demo project with its type layer playing that style
// alone. repointDemo is the edit (pure, tested); makeDemo clones and writes.
//
// A base is a hand-built project (video/index.tsx) that has:
//   const SLUG = '<base>';
//   const SCORE: TypeScore = …;                      the score its lyrics layer plays
//   const X = … score={SCORE} …;                     the scene that draws it, used in one layer of `layers`
//   import { …TypeScore… } from '@mediamake/engine/typokinetics';
// typo-comet-streak is one, and so is every demo made from one.
import { spawnSync } from 'node:child_process';
import { transformSync } from 'esbuild';
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';

export type Picture = 'dark' | 'light';
export type DemoFiles = { index: string; manifest: string; mediamake?: string };
/** What repointDemo gives: the files, and a line for each thing it could not do for the style (a demo is still made). */
export type DemoResult = DemoFiles & { notes?: string[] };
export type DemoTarget = { base: string; slug: string; id: string; picture: Picture };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Where the value that starts at `from` ends: the `;` after it at bracket depth 0, strings skipped. */
const valueEnd = (text: string, from: number): number => {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
    } else if ('{[('.includes(c)) depth++;
    else if ('}])'.includes(c)) depth--;
    else if (c === ';' && depth === 0) return i;
  }
  return -1;
};

const PICTURE_LAYER = (picture: Picture) =>
  `layer({ scene: TypePicture, at: 'all', name: 'picture: as the type wants it (mm typo demo)', props: { score: SCORE, picture: '${picture}' } }),`;

/**
 * A base's files with its slug turned into `slug`, its score into `{ default: '<id>' }`, and a TypePicture layer
 * directly under the lyrics layer saying the picture is `picture` (set again when the base already has one). In the
 * JSON files, every string that is the base's slug or a path under it follows the slug. Throws naming what the base
 * lacks.
 */
export const repointDemo = (files: DemoFiles, o: DemoTarget): DemoResult => {
  const lacks = (what: string) => new Error(`video/index.tsx of ${o.base} has no ${what}: mm typo demo can't point it at a style. Use another --base.`);
  let index = files.index;

  const slugLine = new RegExp(`const SLUG = (['"])${esc(o.base)}\\1;`);
  if (!slugLine.test(index)) throw lacks(`const SLUG = '${o.base}';`);
  index = index.replace(slugLine, () => `const SLUG = '${o.slug}';`);

  const head = /const SCORE: TypeScore = /.exec(index);
  const end = head ? valueEnd(index, head.index + head[0].length) : -1;
  if (!head || end < 0) throw lacks('const SCORE: TypeScore = …;');
  index = `${index.slice(0, head.index)}const SCORE: TypeScore = { default: '${o.id}' };${index.slice(end + 1)}`;

  const existing = /^.*scene: TypePicture\b.*$/m.exec(index);
  if (existing) {
    if (!/picture: '(dark|light)'/.test(existing[0])) throw lacks(`picture: 'dark' or 'light' on its TypePicture layer`);
    index = index.replace(existing[0], () => existing[0].replace(/picture: '(dark|light)'/, `picture: '${o.picture}'`));
  } else {
    const scene = /const (\w+)\b[^\n]*score=\{SCORE\}/.exec(index);
    const layers = index.indexOf('layers: [');
    const use = scene && layers >= 0 ? index.indexOf(scene[1], layers) : -1;
    const layerAt = use >= 0 ? index.lastIndexOf('layer({', use) : -1;
    if (layerAt < layers || layerAt < 0) throw lacks('layer in `layers` that draws its SCORE');
    const indent = index.slice(index.lastIndexOf('\n', layerAt) + 1, layerAt);
    index = `${index.slice(0, layerAt)}${PICTURE_LAYER(o.picture)}\n${indent}${index.slice(layerAt)}`;
    const imports = /import \{([^}]*)\} from '@mediamake\/engine\/typokinetics';/.exec(index);
    if (!imports) throw lacks(`import { TypeScore } from '@mediamake/engine/typokinetics'`);
    if (!/\bTypePicture\b/.test(imports[1])) index = index.replace(imports[0], () => imports[0].replace(/\{\s*/, '{ TypePicture, '));
  }

  const done = withCoverAndBehind(index);
  index = done.index;

  const slugInJson = (text: string) => text.replace(new RegExp(`"${esc(o.base)}(?=["/])`, 'g'), () => `"${o.slug}`);
  return {
    index,
    manifest: slugInJson(files.manifest),
    ...(files.mediamake !== undefined && { mediamake: slugInJson(files.mediamake) }),
    ...(done.notes.length ? { notes: done.notes } : {}),
  };
};

/**
 * The lyrics layer's scene expression, as written, read with TypeScript's parser: the value of the first `scene:` of
 * an object in the `layers: [...]` list that names the lyrics scene `name`, with every `name` in it turned into
 * `${name}Behind`. Undefined when there is none.
 */
const behindSceneOf = (index: string, name: string): string | undefined => {
  const file = ts.createSourceFile('index.tsx', index, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found: string | undefined;
  const named = (n: ts.Node, key: string) =>
    ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name)) && n.name.text === key;
  const visit = (n: ts.Node, inLayers: boolean): void => {
    if (found !== undefined) return;
    if (inLayers && named(n, 'scene')) {
      const value = (n as ts.PropertyAssignment).initializer;
      const ids: ts.Identifier[] = [];
      const collect = (m: ts.Node): void => {
        if (ts.isIdentifier(m) && m.text === name) ids.push(m);
        m.forEachChild(collect);
      };
      collect(value);
      if (ids.length) {
        const start = value.getStart(file);
        let text = value.getText(file);
        for (const id of ids.reverse()) {
          const at = id.getStart(file) - start;
          text = `${text.slice(0, at)}${name}Behind${text.slice(at + name.length)}`;
        }
        found = text;
        return;
      }
    }
    n.forEachChild(child => visit(child, inLayers || named(n, 'layers')));
  };
  visit(file, false);
  return found;
};

export const NO_COVER_NOTE = "this base's cover props are not named COVER: a style that cuts the picture will not cut in this demo";
export const NO_BEHIND_NOTE =
  "this base's lyrics layer has no scene this command can read: no lyrics layer behind the subject in this demo (a style that asks to be behind draws in front)";

/**
 * Whether a file's text parses as TSX: esbuild's parser, a second parser after the TypeScript one that read the scene,
 * so what is written is checked by other code than the code that wrote it. Names are not looked up.
 */
export const parsesAsTsx = (text: string): boolean => {
  try {
    transformSync(text, { loader: 'tsx', logLevel: 'silent' });
    return true;
  } catch {
    return false;
  }
};

const sceneLineOf = (index: string) => /^const (\w+)\b[^\n]*score=\{SCORE\}[^\n]*\/>;$/m.exec(index);

/** The cover step: `cover={COVER}` on the lyrics scene, `typeScore: SCORE` on every layer that takes COVER. */
const withCover = (text: string): { index: string; scored: boolean } => {
  let index = text;
  const first = sceneLineOf(index);
  let scored = /typeScore: SCORE\b/.test(index);
  if (!first || !/^const COVER\b/m.test(index)) return { index, scored };
  if (!/\bcover=/.test(first[0])) index = index.replace(first[0], () => first[0].replace(/\s*\/>;$/, ' cover={COVER} />;'));
  const at = index.indexOf('layers: [');
  if (at >= 0)
    index =
      index.slice(0, at) +
      index.slice(at).replace(/\b(props|cover): COVER\b/g, (_, key) => {
        scored = true;
        return `${key}: { ...COVER, typeScore: SCORE }`;
      });
  return { index, scored };
};

/** The behind step: the lyrics scene again, `layer="behind"`, in a layer directly under the subject. Null when it can't. */
const withBehind = (index: string): string | null => {
  const first = sceneLineOf(index);
  if (!first) return null;
  const name = first[1];
  // a const of the behind scene's name already there would collide
  if (new RegExp(`\\b(const|let|var|function|class)\\s+${name}Behind\\b`).test(index)) return null;
  const from = index.indexOf('layers: [');
  if (from < 0) return null;
  const subject = /name: '[^'\n]*\bsubject\b[^'\n]*'/.exec(index.slice(from));
  const layerAt = subject ? index.lastIndexOf('layer({', from + subject.index) : -1;
  if (layerAt < from) return null;
  // the lyrics layer's scene, as written (a wrapper round it keeps the lyrics in the picture's camera)
  const behindScene = behindSceneOf(index, name);
  if (!behindScene) return null;
  const indent = index.slice(index.lastIndexOf('\n', layerAt) + 1, layerAt);
  const placed = `${index.slice(0, layerAt)}layer({ scene: ${behindScene}, at: 'all', name: 'lyrics: the styles behind the cut-out (mm typo demo)', props: {} }),\n${indent}${index.slice(layerAt)}`;
  const line = sceneLineOf(placed)!;
  const front = line[0].replace(/\s*\/>;$/, ' layer="front" />;');
  const behind = front.replace(`const ${name}`, `const ${name}Behind`).replace('layer="front"', 'layer="behind"');
  return placed.replace(line[0], () => `${front}\n${behind}`);
};

/**
 * The base's lyrics scene (the `const X … score={SCORE} … />;` line) gets `cover={COVER}` when the base has a `const
 * COVER`, so its styles get the artwork, and every layer that takes COVER (`props: COVER`, `cover: COVER`) gets it with
 * `typeScore: SCORE`, so a re-crop a style asks for moves the picture. When `layers` has a layer named after the subject
 * (its name says "subject"), a copy of the lyrics scene with `layer="behind"` goes in a new layer directly under it,
 * in the same wrapper as the lyrics layer (its camera), and the first one gets `layer="front"`, as lookLayers does for a
 * look with a subject. What a base has already is left as it is. What it can't do (no COVER to give the score, no
 * lyrics scene it can read) it leaves alone and says in a note.
 *
 * Each step is kept only when the text it gives still parses as TSX, so the result always parses or is the text as it
 * came; a step left out (or a behind scene name already taken) gets its note. A base that does not parse as it comes
 * is left as it is, with no note.
 */
const withCoverAndBehind = (text: string): { index: string; notes: string[] } => {
  const notes: string[] = [];
  if (!sceneLineOf(text) || !parsesAsTsx(text)) return { index: text, notes };
  let index = text;
  const cover = withCover(index);
  if (cover.index !== index && !parsesAsTsx(cover.index)) notes.push(NO_COVER_NOTE);
  else {
    index = cover.index;
    if (!cover.scored) notes.push(NO_COVER_NOTE);
  }
  if (/layer="behind"/.test(index)) return { index, notes };
  const subject = /name: '[^'\n]*\bsubject\b[^'\n]*'/.test(index.slice(Math.max(0, index.indexOf('layers: ['))));
  if (!subject || index.indexOf('layers: [') < 0) return { index, notes };
  const behind = withBehind(index);
  if (behind === null || !parsesAsTsx(behind)) notes.push(NO_BEHIND_NOTE);
  else index = behind;
  return { index, notes };
};

/** A base is named by a plain project slug: letters, digits, dashes and underscores, never a path. */
export const plainSlug = (slug: string): boolean => /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(slug);

/**
 * Makes projects/typo-<id> as a clone of projects/<base> (APFS clone on a Mac: no space taken until a file changes)
 * and points it at the style. Only the project's folder is cloned, never its renders. A folder already there is left
 * alone (made: false). The edit is worked out before anything is copied, so a base that can't be pointed makes
 * nothing. The clone is made in a new hidden folder beside it and renamed into place only when it is whole; if any
 * step fails, that folder (made in this run) is removed, and nothing else is.
 */
export const makeDemo = (o: { projects: string; base: string; id: string; picture: Picture }): { dir: string; made: boolean; notes?: string[] } => {
  if (!plainSlug(o.base)) throw new Error(`--base takes a project's slug (letters, digits, dashes), not "${o.base}".`);
  const slug = `typo-${o.id}`;
  const dir = path.join(o.projects, slug);
  if (fs.existsSync(dir)) return { dir, made: false };
  const from = path.join(o.projects, o.base);
  const read = (rel: string) => (fs.existsSync(path.join(from, rel)) ? fs.readFileSync(path.join(from, rel), 'utf8') : undefined);
  const index = read('video/index.tsx');
  const manifest = read('manifest.json');
  if (index === undefined || manifest === undefined) throw new Error(`No base project with video/index.tsx and manifest.json at ${from}.`);
  const files = repointDemo({ index, manifest, mediamake: read('mediamake.json') }, { base: o.base, slug, id: o.id, picture: o.picture });
  let n = 1;
  while (fs.existsSync(path.join(o.projects, `.${slug}.making-${n}`))) n++;
  const tmp = path.join(o.projects, `.${slug}.making-${n}`);
  try {
    const cp = spawnSync('cp', process.platform === 'darwin' ? ['-c', '-R', from, tmp] : ['-R', '--reflink=auto', from, tmp], { encoding: 'utf8' });
    if (cp.status !== 0) throw new Error(`Could not clone ${from}: ${(cp.stderr ?? '').trim()}`);
    fs.writeFileSync(path.join(tmp, 'video/index.tsx'), files.index);
    fs.writeFileSync(path.join(tmp, 'manifest.json'), files.manifest);
    if (files.mediamake !== undefined) fs.writeFileSync(path.join(tmp, 'mediamake.json'), files.mediamake);
    fs.renameSync(tmp, dir);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  return { dir, made: true, ...(files.notes && { notes: files.notes }) };
};
