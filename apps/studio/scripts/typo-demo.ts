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

/** An identifier that is a key, not a name looked up: `o.X`, `{ X: … }`, `<a X={…} />`, a method or member named X. */
const isKey = (id: ts.Identifier): boolean => {
  const p = id.parent;
  return (
    ((ts.isPropertyAccessExpression(p) || ts.isQualifiedName(p) || ts.isJsxAttribute(p)) && (ts.isQualifiedName(p) ? p.right : p.name) === id) ||
    ((ts.isPropertyAssignment(p) ||
      ts.isMethodDeclaration(p) ||
      ts.isPropertyDeclaration(p) ||
      ts.isGetAccessorDeclaration(p) ||
      ts.isSetAccessorDeclaration(p) ||
      ts.isPropertySignature(p) ||
      ts.isMethodSignature(p) ||
      ts.isEnumMember(p)) &&
      p.name === id) ||
    (ts.isBindingElement(p) && p.propertyName === id)
  );
};

/** An identifier that declares a binding of its name (a parameter, a local, a function, class or type parameter). */
const isBinding = (id: ts.Identifier): boolean => {
  const p = id.parent;
  return (
    (ts.isParameter(p) ||
      ts.isVariableDeclaration(p) ||
      ts.isFunctionExpression(p) ||
      ts.isFunctionDeclaration(p) ||
      ts.isClassExpression(p) ||
      ts.isClassDeclaration(p) ||
      ts.isTypeParameterDeclaration(p) ||
      ts.isBindingElement(p)) &&
    p.name === id
  );
};

const parseTsx = (text: string) => ts.createSourceFile('index.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** The first `layers: [...]` list in the file. */
const layersOf = (file: ts.SourceFile): ts.ArrayLiteralExpression | undefined => {
  let list: ts.ArrayLiteralExpression | undefined;
  const find = (n: ts.Node): void => {
    if (list) return;
    if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && n.name.text === 'layers' && ts.isArrayLiteralExpression(n.initializer)) list = n.initializer;
    else n.forEachChild(find);
  };
  find(file);
  return list;
};

/** A layer object's own property `key` (`key: …`, or a shorthand `{ key }`). */
const ownProperty = (o: ts.ObjectLiteralExpression, key: string) =>
  o.properties.find(
    (p): p is ts.PropertyAssignment | ts.ShorthandPropertyAssignment =>
      (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === key,
  );

/** The object literal a `layers` element is: the argument of `layer({ … })`, or the element itself. */
const layerObject = (e: ts.Expression): ts.ObjectLiteralExpression | undefined => {
  if (ts.isObjectLiteralExpression(e)) return e;
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'layer' && e.arguments[0] && ts.isObjectLiteralExpression(e.arguments[0]))
    return e.arguments[0];
  return undefined;
};

/**
 * The lyrics layer's scene expression, as written, read with TypeScript's parser: the value of the first `scene:` of
 * a layer's own object in the `layers: [...]` list (never one inside its props) that names the lyrics scene `name`,
 * with every `name` in it that is looked up turned into `${name}Behind` (a key named like it, `o.X` or `{ X: … }`, is
 * left; `{ X }` becomes `{ X: XBehind }`). Undefined when there is none, or when that scene declares a binding of
 * `name` itself (a parameter or a local): what it would mean is left to the base.
 */
const behindSceneOf = (index: string, name: string): string | undefined => {
  const file = parseTsx(index);
  const list = layersOf(file);
  for (const element of list?.elements ?? []) {
    const own = layerObject(element);
    const scene = own?.properties.find(
      (p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === 'scene',
    );
    if (!scene) continue;
    const value = scene.initializer;
    const ids: ts.Identifier[] = [];
    let shadowed = false;
    const collect = (m: ts.Node): void => {
      if (ts.isIdentifier(m) && m.text === name) {
        if (isBinding(m)) shadowed = true;
        else if (!isKey(m)) ids.push(m);
      }
      m.forEachChild(collect);
    };
    collect(value);
    if (!ids.length) continue;
    if (shadowed) return undefined;
    const start = value.getStart(file);
    let text = value.getText(file);
    for (const id of ids.reverse()) {
      const at = id.getStart(file) - start;
      const renamed = ts.isShorthandPropertyAssignment(id.parent) ? `${name}: ${name}Behind` : `${name}Behind`;
      text = `${text.slice(0, at)}${renamed}${text.slice(at + name.length)}`;
    }
    return text;
  }
  return undefined;
};

export const NO_COVER_NOTE = "this base's cover props are not named COVER: a style that cuts the picture will not cut in this demo";
export const NO_BEHIND_NOTE =
  "this base's lyrics layer has no scene this command can read: no lyrics layer behind the subject in this demo (a style that asks to be behind draws in front)";
export const NO_SUBJECT_NOTE =
  "this base's subject layer has no props this command can read (an object naming its image or stages, or a name): the styles that draw the artwork get the plate only, without the subject";
/** The note when the behind scene's name is taken in the base. */
export const behindTakenNote = (name: string) => `this base already has a ${name}Behind: no behind layer was added`;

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

const SCENE_LINES = /^const \w+\b[^\n]*score=\{SCORE\}[^\n]*\/>;$/gm;

/**
 * The subject step: the base's subject layer (the first in `layers` whose name says "subject") hands its props to the
 * lyrics scene(s) as `subject={…}`, so the styles' artwork has her cut-out over the plate (TypeScore's `subject`). Props
 * that are a name are given as that name; an object literal naming her `image` or `stages` becomes `const SUBJECT = …;`
 * directly before the statement that holds `layers`, and the layer takes `props: SUBJECT`, so the layer and the lyrics
 * share one copy. Unchanged (null) when there is no subject layer or every lyrics scene has its subject; the note when
 * the props can't be read, the lyrics have no cover (her cut-out lines up with the cover only) or SUBJECT is taken.
 */
/**
 * Whether the base seems to have a subject layer this command cannot read: a layer whose name is not a plain string
 * but says "subject", an element of `layers` that is not a layer object (a spread from a helper, a call) and mentions
 * a subject, or a `layers` that is not a list and does. A base with nothing of the kind has no subject layer.
 */
const looksLikeSubject = (file: ts.SourceFile, list: ts.ArrayLiteralExpression | undefined): boolean => {
  const says = (n: ts.Node) => /subject/i.test(n.getText(file));
  if (!list) {
    let other: ts.Expression | undefined;
    const find = (n: ts.Node): void => {
      if (other) return;
      if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && n.name.text === 'layers') other = n.initializer;
      else n.forEachChild(find);
    };
    find(file);
    return !!other && says(other);
  }
  return list.elements.some(e => {
    const own = layerObject(e);
    if (!own) return says(e);
    const name = ownProperty(own, 'name');
    return !!name && !(ts.isPropertyAssignment(name) && ts.isStringLiteralLike(name.initializer)) && says(name);
  });
};

const withSubject = (index: string): { index: string } | { note: string } | null => {
  const note = { note: NO_SUBJECT_NOTE };
  const file = parseTsx(index);
  const list = layersOf(file);
  const own = list?.elements.map(layerObject).find(o => {
    const name = o && ownProperty(o, 'name');
    return !!name && ts.isPropertyAssignment(name) && ts.isStringLiteralLike(name.initializer) && /\bsubject\b/.test(name.initializer.text);
  });
  if (!own) return looksLikeSubject(file, list) ? note : null;
  const lines = [...index.matchAll(SCENE_LINES)].map(m => m[0]);
  if (!lines.length || lines.every(l => /\bsubject=/.test(l))) return null;
  if (!lines.every(l => /\bcover=/.test(l))) return note;
  const props = ownProperty(own, 'props');
  const value = props && ts.isPropertyAssignment(props) ? props.initializer : undefined;
  let text = index;
  let name: string;
  if (value && ts.isIdentifier(value)) name = value.text;
  else if (value && ts.isObjectLiteralExpression(value) && (ownProperty(value, 'image') || ownProperty(value, 'stages'))) {
    if (/\b(const|let|var|function|class)\s+SUBJECT\b/.test(index)) return note;
    name = 'SUBJECT';
    // the statement that holds `layers`, at the top level; a list inside a function or a block is left alone (her
    // props could use its local bindings, which a top-level const would not see)
    let top: ts.Node = list!;
    while (top.parent && !ts.isSourceFile(top.parent)) {
      if (ts.isFunctionLike(top.parent) || ts.isBlock(top.parent)) return note;
      top = top.parent;
    }
    const start = value.getStart(file);
    // her props as written, their indentation taken back by the property's own
    const lineStart = index.lastIndexOf('\n', props!.getStart(file)) + 1;
    const indent = props!.getStart(file) - lineStart;
    const literal = value
      .getText(file)
      .split('\n')
      .map((l, i) => (i === 0 ? l : l.replace(new RegExp(`^ {0,${indent}}`), '')))
      .join('\n');
    text = `${index.slice(0, start)}SUBJECT${index.slice(value.getEnd())}`;
    const at = top.getStart(file);
    text = `${text.slice(0, at)}const SUBJECT = ${literal};\n${text.slice(at)}`;
  } else return note;
  text = text.replace(SCENE_LINES, l =>
    /\bsubject=/.test(l) ? l : / layer="/.test(l) ? l.replace(' layer="', ` subject={${name}} layer="`) : l.replace(/\s*\/>;$/, ` subject={${name}} />;`),
  );
  return { index: text };
};

/** The behind step: the lyrics scene again, `layer="behind"`, in a layer directly under the subject; or the note saying why not. */
const withBehind = (index: string): { index: string } | { note: string } => {
  const unread = { note: NO_BEHIND_NOTE };
  const first = sceneLineOf(index);
  if (!first) return unread;
  const name = first[1];
  // a const of the behind scene's name already there would collide
  if (new RegExp(`\\b(const|let|var|function|class)\\s+${name}Behind\\b`).test(index)) return { note: behindTakenNote(name) };
  const from = index.indexOf('layers: [');
  if (from < 0) return unread;
  const subject = /name: '[^'\n]*\bsubject\b[^'\n]*'/.exec(index.slice(from));
  const layerAt = subject ? index.lastIndexOf('layer({', from + subject.index) : -1;
  if (layerAt < from) return unread;
  // the lyrics layer's scene, as written (a wrapper round it keeps the lyrics in the picture's camera)
  const behindScene = behindSceneOf(index, name);
  if (!behindScene) return unread;
  const indent = index.slice(index.lastIndexOf('\n', layerAt) + 1, layerAt);
  const placed = `${index.slice(0, layerAt)}layer({ scene: ${behindScene}, at: 'all', name: 'lyrics: the styles behind the cut-out (mm typo demo)', props: {} }),\n${indent}${index.slice(layerAt)}`;
  const line = sceneLineOf(placed)!;
  const front = line[0].replace(/\s*\/>;$/, ' layer="front" />;');
  const behind = front.replace(`const ${name}`, `const ${name}Behind`).replace('layer="front"', 'layer="behind"');
  return { index: placed.replace(line[0], () => `${front}\n${behind}`) };
};

/**
 * The base's lyrics scene (the `const X … score={SCORE} … />;` line) gets `cover={COVER}` when the base has a `const
 * COVER`, so its styles get the artwork, and every layer that takes COVER (`props: COVER`, `cover: COVER`) gets it with
 * `typeScore: SCORE`, so a re-crop a style asks for moves the picture. When `layers` has a layer named after the subject
 * (its name says "subject"), a copy of the lyrics scene with `layer="behind"` goes in a new layer directly under it,
 * in the same wrapper as the lyrics layer (its camera), and the first one gets `layer="front"`, as lookLayers does for a
 * look with a subject. What a base has already is left as it is. What it can't do (no COVER to give the score, no
 * lyrics scene it can read, a behind scene's name already taken) it leaves alone and says in a note.
 *
 * Each step is kept only when the text it gives still parses as TSX, so the result always parses or is the text as it
 * came; a step left out gets its note. A base that does not parse as it comes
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
  const subject = withSubject(index);
  if (subject && 'note' in subject) notes.push(subject.note);
  else if (subject && !parsesAsTsx(subject.index)) notes.push(NO_SUBJECT_NOTE);
  else if (subject) index = subject.index;
  if (/layer="behind"/.test(index)) return { index, notes };
  const hasSubject = /name: '[^'\n]*\bsubject\b[^'\n]*'/.test(index.slice(Math.max(0, index.indexOf('layers: ['))));
  if (!hasSubject || index.indexOf('layers: [') < 0) return { index, notes };
  const behind = withBehind(index);
  if ('note' in behind) notes.push(behind.note);
  else if (!parsesAsTsx(behind.index)) notes.push(NO_BEHIND_NOTE);
  else index = behind.index;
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
