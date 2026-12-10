'use client';

import { namedFor, NO_STYLE, scoreText, styleOf, tidy } from '@/lib/typokinetics/score';
import { shelf } from '@/lib/typokinetics/shelf';
import { checkBeforeSave, nothingNew, typePath, writeTypeFile, type TypeFile } from '@/lib/typokinetics/type-file';
import { FolderSource } from '@/lib/remotion-editor/folder-source';
import type { ProjectSource } from '@/lib/remotion-editor/source';
import { requestReadWrite } from '@/lib/revisions/fs';
import { useTypokinetics } from './store';

/*
 * The score's two ways out: "Copy for Claude" (the score as text) and "Save to project", which writes
 * the picked project's video/type.json and nothing else. A save asks for write access with the click,
 * reads the file again, and asks before keeping a score saved meanwhile (by Claude or another tab) as
 * an earlier one. The pure half is lib/typokinetics/type-file.ts.
 */

const cards = shelf?.styles ?? [];

/** The score as Claude takes it: tidy, with the picked project's slug once it has landed, or a Library song's name (its own, on one line). */
export const claudeText = (): string => {
  const { score, picked, song, pickSource } = useTypokinetics.getState();
  return scoreText(tidy(score, cards), namedFor(picked, !!pickSource, song?.title));
};

/** Copies the text; false when the browser refuses or has no clipboard, so the page shows it to copy by hand. */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

/** The engine the page is running: the version in its engine.json (the site's served copy, or the repo's on `next dev`). */
const versions = new WeakMap<ProjectSource, Promise<string>>();
export const engineVersion = (engine: ProjectSource | null): Promise<string> => {
  if (!engine) return Promise.resolve('unknown');
  let version = versions.get(engine);
  if (!version) {
    version = engine
      .readTexts(['engine.json'])
      .then(read => {
        const v = (JSON.parse(read['engine.json'] ?? '{}') as { version?: unknown }).version;
        return typeof v === 'string' && v ? v : 'unknown';
      })
      .catch(() => 'unknown');
    versions.set(engine, version);
  }
  return version;
};

/** The question a save asks before writing over a file it did not write itself. */
export type SaveQuestion = { kind: 'changed'; savedAt: string } | { kind: 'unreadable' };

/** What a save ends with: the plain sentence to show, and whether it saved. Null: the person said no to the question. */
export type SaveOutcome = { saved: boolean; message: string } | null;

const timeNow = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * "Save to project": write access (asked with the click when the folder was opened read-only), the file
 * read again, the question when it changed or can't be read, then video/type.json written.
 */
export async function saveToProject(ask: (question: SaveQuestion) => Promise<boolean>): Promise<SaveOutcome> {
  const start = useTypokinetics.getState();
  const source = start.pickSource;
  if (start.picked.kind !== 'project' || !source) return { saved: false, message: 'Pick a project to save the score into it.' };
  if (!styleOf(start.score.default)) return { saved: false, message: 'Pick a style first.' };
  const slug = start.picked.slug;
  const stillHere = () => {
    const s = useTypokinetics.getState();
    return s.picked.kind === 'project' && s.picked.slug === slug && s.pickSource === source;
  };

  // 1. write access first, while the click still counts
  if (source instanceof FolderSource) {
    const access = await requestReadWrite(source.root);
    if (access !== 'granted') return { saved: false, message: "The browser didn't allow saving into the folder, so nothing was saved. Try again and choose Allow." };
  }
  const engine = await engineVersion(start.engine);

  // 2. the file again, against what the page last read or wrote; a question for anything else found there
  const seen = start.typeFile?.slug === slug ? start.typeFile.text : null;
  let agreed: string | null | undefined;
  let onDisk: TypeFile | null;
  let diskText: string | null;
  for (;;) {
    let check;
    try {
      check = await checkBeforeSave(source, slug, seen);
    } catch (e) {
      return { saved: false, message: `Couldn't read ${typePath(slug)} before saving: ${message(e)}` };
    }
    const unexpected = !check.readable || (check.changed && check.text !== null);
    if (!unexpected || check.text === agreed) {
      onDisk = check.file;
      diskText = check.text;
      break;
    }
    const yes = await ask(check.file ? { kind: 'changed', savedAt: check.file.savedAt } : { kind: 'unreadable' });
    if (!yes) return null;
    // read once more: a file that changed again while the question was open is asked about again
    agreed = check.text;
  }
  if (!stillHere()) return { saved: false, message: 'Another song was picked meanwhile, so nothing was saved.' };

  // 3. the score as it is now, tidy; the picture only when the person changed it
  const s = useTypokinetics.getState();
  const now = {
    score: tidy(s.score, cards),
    ...(s.region && { region: s.region }),
    ...(s.picture.mode !== s.pictureGiven && { picture: s.picture.mode }),
    engine,
    savedAt: new Date().toISOString(),
  };
  if (now.score.default === NO_STYLE) return { saved: false, message: 'Pick a style first.' };
  // what the page looks like as saved: a re-pick keeps the page only when it changes after this
  const look = { score: now.score, region: s.region, picture: s.picture.mode };
  if (nothingNew(onDisk, now)) {
    // what is on disk is the page's score: a later save compares with it (only while the project is still the one picked)
    if (stillHere()) useTypokinetics.getState().typeSaved({ slug, text: diskText, file: onDisk }, look);
    return { saved: false, message: 'Nothing new to save.' };
  }
  try {
    const written = await writeTypeFile(source, slug, onDisk, now);
    // another song picked while it wrote: the file is saved, and the page now on screen is left as it is
    if (stillHere()) useTypokinetics.getState().typeSaved({ slug, text: written.text, file: written.file }, look);
    return { saved: true, message: `Saved to projects/${slug}/video/type.json at ${timeNow()}.` };
  } catch (e) {
    const why = message(e);
    if (/\/video is missing$/.test(why)) return { saved: false, message: `This project has no video folder yet. Run mm prepare ${slug} first.` };
    if (e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError'))
      return { saved: false, message: "The browser didn't allow saving into the folder, so nothing was saved. Try again and choose Allow." };
    return { saved: false, message: `Couldn't save ${typePath(slug)}: ${why}` };
  }
}
