/**
 * Font mixes kept in the cloud. Unlike a layout or an effect, a font mix can be made by a member: a
 * Cohort member (or an admin) saves one for everyone, and only the member who made it, or an admin,
 * deletes it. Everyone sees the mixes and who made each, by a display name or a GitHub login, never
 * an email. This file is the record and the rules, with no database.
 */
import { customMix, faceLabel, FACES, FONT_MIXES, type Face, type FontMix, type FontMixKind } from './font-mixes';

/** A saved mix as everyone may see it. */
export type CloudMix = {
  id: string;
  name: string;
  kind: FontMixKind;
  faces: Face[];
  about: string;
  tags: string[];
  /** The member who made it: a display name or a GitHub login, 'A member' when unknown. */
  by: string;
  /** Whether the caller made it. */
  mine: boolean;
  /** When it was saved (ISO). */
  at: string;
};

/** What the page is told: the saved mixes, newest first, and what the caller may do. */
export type MixesAnswer = { mixes: CloudMix[]; can: { create: boolean; deleteAny: boolean }; why?: string };

/** The most mixes one member may have saved. */
export const MOST_MIXES_EACH = 30;
/** The most mixes the list returns, newest first. */
export const MOST_CLOUD_MIXES = 500;

/** Why a signed-out visitor, and a member below Cohort, can't save one. */
export const SIGN_IN_TO_SAVE = 'Sign in to save a font mix for everyone.';
export const COHORT_SAVES = 'Saving a font mix for everyone is open to Cohort members.';
/** The name a mix's maker has when their account says none. */
export const A_MEMBER = 'A member';
/** The tag every saved mix carries. */
export const SHARED_TAG = 'shared';

const KINDS: FontMixKind[] = ['single', 'pair', 'group'];
const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
const MOST_FAMILY = 80;
const NAME = { least: 2, most: 60 };
const MOST_ABOUT = 200;
const ID = /^[a-z][a-z0-9-]{0,199}$/;
/** Whether a text has a control character (a tab, a line break, an escape). */
const hasControl = (text: string): boolean =>
  [...text].some(ch => {
    const code = ch.codePointAt(0) ?? 0;
    return code < 0x20 || (code >= 0x7f && code <= 0x9f);
  });

const isKind = (value: unknown): value is FontMixKind => KINDS.includes(value as FontMixKind);

/** One face, checked: its family a plain name, its weight a hundred from 100 to 900. */
const faceOf = (raw: unknown): Face | string => {
  const face = raw as Partial<Record<keyof Face, unknown>> | null;
  if (!face || typeof face !== 'object' || Array.isArray(face)) return 'every face is { family, weight, italic?, caps? }';
  const family = typeof face.family === 'string' ? face.family.trim() : '';
  if (!family || family.length > MOST_FAMILY || hasControl(family) || !/[a-z0-9]/i.test(family)) return `a face's family is a font's name of at most ${MOST_FAMILY} characters`;
  if (typeof face.weight !== 'number' || !WEIGHTS.includes(face.weight)) return `the weight of ${family} must be one of ${WEIGHTS.join(', ')}`;
  for (const flag of ['italic', 'caps'] as const) if (face[flag] !== undefined && typeof face[flag] !== 'boolean') return `${flag} of ${family} must be true or false`;
  return { family, weight: face.weight, ...(face.italic === true && { italic: true as const }), ...(face.caps === true && { caps: true as const }) };
};

/** The ids the built-in mixes would have if a member had built them: the same faces give the same id. */
const builtIn = (): Map<string, string> =>
  new Map(FONT_MIXES.flatMap(mix => (customMix(mix.kind, mix.faces) ? [[customMix(mix.kind, mix.faces)!.id, mix.name] as [string, string]] : [])));

/**
 * A request to save a mix, checked: `{ kind, faces, name?, about? }`. The mix is built from its faces,
 * so the same faces always give the same id; a name and a line about it are taken when given. A mix
 * the page already has built in is refused.
 */
export function parseMixRequest(body: unknown): { mix: FontMix } | { error: string } {
  const { kind, faces, name, about } = (body ?? {}) as Record<string, unknown>;
  if (!isKind(kind)) return { error: `kind must be one of ${KINDS.join(', ')}` };
  const { least, most } = FACES[kind];
  const count = least === most ? `${least}` : `${least} to ${most}`;
  if (!Array.isArray(faces) || faces.length < least || faces.length > most) return { error: `a ${kind} mix has ${count} ${most === 1 ? 'face' : 'faces'}` };
  const checked: Face[] = [];
  for (const raw of faces) {
    const face = faceOf(raw);
    if (typeof face === 'string') return { error: face };
    checked.push(face);
  }
  const built = customMix(kind, checked);
  if (!built || !ID.test(built.id)) return { error: `a ${kind} mix has ${count} ${most === 1 ? 'face' : 'faces'}, each a font's name in letters and digits` };
  const same = builtIn().get(built.id);
  if (same) return { error: `The page already has this mix: ${same}` };

  let title = built.name;
  if (name !== undefined) {
    if (typeof name !== 'string') return { error: 'name must be text' };
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (trimmed.length < NAME.least || trimmed.length > NAME.most || hasControl(trimmed)) return { error: `name must be ${NAME.least} to ${NAME.most} characters` };
    title = trimmed;
  }
  let line = `A mix a member shared: ${checked.map(faceLabel).join('; ')}.`;
  if (about !== undefined) {
    if (typeof about !== 'string') return { error: 'about must be text' };
    const trimmed = about.trim().replace(/\s+/g, ' ');
    if (trimmed.length > MOST_ABOUT || hasControl(trimmed)) return { error: `about must be at most ${MOST_ABOUT} characters` };
    if (trimmed) line = trimmed;
  }
  // saved for everyone: no longer a mix of the person's own on one browser
  return { mix: { id: built.id, name: title, kind, faces: built.faces, about: line, tags: [SHARED_TAG] } };
}

/** One saved mix from an answer, checked; null when it isn't one the page can draw. */
const cloudMixOf = (raw: unknown): CloudMix | null => {
  const mix = raw as Partial<Record<keyof CloudMix, unknown>> | null;
  if (!mix || typeof mix !== 'object' || Array.isArray(mix)) return null;
  if (typeof mix.id !== 'string' || !ID.test(mix.id) || typeof mix.name !== 'string' || !mix.name.trim() || !isKind(mix.kind) || !Array.isArray(mix.faces)) return null;
  const { least, most } = FACES[mix.kind];
  if (mix.faces.length < least || mix.faces.length > most) return null;
  const faces: Face[] = [];
  for (const raw of mix.faces) {
    const face = faceOf(raw);
    if (typeof face === 'string') return null;
    faces.push(face);
  }
  return {
    id: mix.id,
    name: mix.name.trim().slice(0, NAME.most),
    kind: mix.kind,
    faces,
    about: typeof mix.about === 'string' ? mix.about.slice(0, MOST_ABOUT) : '',
    tags: Array.isArray(mix.tags) ? mix.tags.filter((tag): tag is string => typeof tag === 'string' && tag.length <= 40).slice(0, 12) : [],
    // a name with an @ could be an email: never shown
    by: typeof mix.by === 'string' && mix.by.trim() && !mix.by.includes('@') ? mix.by.trim().slice(0, 80) : A_MEMBER,
    mine: mix.mine === true,
    at: typeof mix.at === 'string' ? mix.at : '',
  };
};

/** An answer from the server, checked; null when it isn't one. A malformed mix is dropped. */
export function parseMixesAnswer(raw: unknown): MixesAnswer | null {
  const { mixes, can, why } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(mixes) || !can || typeof can !== 'object' || Array.isArray(can)) return null;
  const { create, deleteAny } = can as Record<string, unknown>;
  const seen = new Set<string>();
  const kept = mixes.flatMap(one => {
    const mix = cloudMixOf(one);
    if (!mix || seen.has(mix.id)) return [];
    seen.add(mix.id);
    return [mix];
  });
  return {
    mixes: kept.slice(0, MOST_CLOUD_MIXES),
    can: { create: create === true, deleteAny: deleteAny === true },
    ...(typeof why === 'string' && why.trim() && { why: why.trim().slice(0, 200) }),
  };
}

/** Whether the caller may delete a mix: the member who made it, or an admin. */
export const canDelete = (mix: { mine: boolean }, can: { deleteAny: boolean }): boolean => mix.mine || can.deleteAny;

/** A saved mix as the page's own kind of mix (`FontMix`), to draw it and to put it in the cart. */
export const mixOf = (mix: CloudMix): FontMix => ({ id: mix.id, name: mix.name, kind: mix.kind, faces: mix.faces, about: mix.about, tags: mix.tags });
