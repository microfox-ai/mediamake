import { clock } from './transcript';
import type { RangeWord, TranscriptRevision, TranscriptStamp, TWord } from './types';

/*
 * A revision names words by their number (#i among the transcript's words), which holds only for the transcript as it
 * was when the edits were made. Once the transcript changes (Claude applied a revision: a word split in two, one deleted)
 * every later number moves, so an edit kept by number lands on the wrong word. These find each edit's word again by
 * what it was (its text and its time), keep the edits whose word is still there, and name the ones that are not.
 */

/** Two times this close (seconds) are the same word's. */
const EPS = 0.02;
const near = (a: number, b: number) => Math.abs(a - b) < EPS;

/** What a transcript's words were when a revision was made: their count and a hash of their text, times and lines. */
export function stampOf(base: TWord[]): TranscriptStamp {
  let h = 0x811c9dc5;
  for (const w of base) {
    const s = `${w.text}|${w.start}|${w.end}|${w.stanza ?? ''}|${w.line ?? ''}\n`;
    for (let k = 0; k < s.length; k++) {
      h ^= s.charCodeAt(k);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return { words: base.length, hash: h.toString(16).padStart(8, '0') };
}

export const sameStamp = (a: TranscriptStamp | undefined, b: TranscriptStamp) => !!a && a.words === b.words && a.hash === b.hash;

/**
 * Where a word is now: the same number when the word there still reads `text` (and starts at `start`, when known),
 * else the word with that text at that time. Null when it is gone (deleted, rewritten, moved in time).
 */
export function locate(base: TWord[], i: number, text: string, start?: number): number | null {
  const w = base[i];
  if (w && w.text === text && (start === undefined || near(w.start, start))) return i;
  if (start === undefined) return null;
  const hit = base.find(b => b.text === text && near(b.start, start));
  return hit ? hit.i : null;
}

export interface Rebased {
  revision: TranscriptRevision;
  /** The edits left out, in words, for the user. */
  dropped: string[];
}

/**
 * The revision's edits on the transcript as it is now (`base`).
 *
 * - `before`: the words the edits were made on, when known (the screen still holds them): it gives the time of edits
 *   that carry only a number and a text (rewrites, line moves, splits and joins).
 * - `applied`: a revision Claude already wrote into the transcript (status done): its edits are left out without a
 *   word, since the file has them now.
 */
export function rebaseRevision(rev: TranscriptRevision, base: TWord[], opts: { before?: TWord[]; applied?: TranscriptRevision | null } = {}): Rebased {
  const { before, applied } = opts;
  const dropped: string[] = [];
  const startOf = (i: number, text: string) => {
    const b = before?.[i];
    return b && b.text === text ? b.start : undefined;
  };

  const has = <T>(list: T[] | undefined, key: (x: T) => string) => {
    const keys = new Set((list ?? []).map(key));
    return (x: T) => keys.has(key(x));
  };
  const appliedMark = has(applied?.marks, m => m.id);
  const appliedRange = has(applied?.missingRanges, r => r.id);
  const appliedTiming = has(applied?.timings, t => `${t.i}|${t.to.start}|${t.to.end}`);
  const appliedDel = has(applied?.deleted, d => `${d.i}|${d.text}|${d.start}`);
  const appliedRewrite = has(applied?.rewrites, r => `${r.i}|${r.from}|${r.to}`);
  const appliedMove = has(applied?.lineMoves, m => `${m.i}|${m.text}|${m.to.stanza}.${m.to.line}`);
  const appliedEdit = has(applied?.lineEdits, e => `${e.kind}|${e.i}|${e.text}`);

  const timings: TranscriptRevision['timings'] = [];
  for (const t of rev.timings) {
    if (appliedTiming(t)) continue;
    const j = locate(base, t.i, t.text, t.from.start);
    // the word must still have the times the edit moves it from
    if (j === null || !near(base[j].end, t.from.end)) dropped.push(`the time of #${t.i} "${t.text}" (${clock(t.from.start)})`);
    else timings.push({ ...t, i: j });
  }

  const deleted: NonNullable<TranscriptRevision['deleted']> = [];
  for (const d of rev.deleted ?? []) {
    if (appliedDel(d)) continue;
    const j = locate(base, d.i, d.text, d.start);
    if (j === null) dropped.push(`deleting #${d.i} "${d.text}" (${clock(d.start)})`);
    else deleted.push({ ...d, i: j });
  }

  const rewrites: NonNullable<TranscriptRevision['rewrites']> = [];
  for (const r of rev.rewrites ?? []) {
    if (appliedRewrite(r)) continue;
    const start = r.start ?? startOf(r.i, r.from);
    const j = locate(base, r.i, r.from, start);
    if (j === null) dropped.push(`the rewrite of #${r.i} "${r.from}" → "${r.to}"`);
    else rewrites.push({ ...r, i: j, start: base[j].start });
  }

  const lineMoves: NonNullable<TranscriptRevision['lineMoves']> = [];
  for (const m of rev.lineMoves ?? []) {
    if (appliedMove(m)) continue;
    const j = locate(base, m.i, m.text, startOf(m.i, m.text));
    // …and still on the line it moves from
    if (j === null || base[j].stanza !== m.from.stanza || base[j].line !== m.from.line) dropped.push(`moving #${m.i} "${m.text}" to another line`);
    else lineMoves.push({ ...m, i: j });
  }

  const lineEdits: NonNullable<TranscriptRevision['lineEdits']> = [];
  for (const e of rev.lineEdits ?? []) {
    if (appliedEdit(e)) continue;
    const j = locate(base, e.i, e.text, startOf(e.i, e.text));
    if (j === null) dropped.push(`the line ${e.kind} at #${e.i} "${e.text}"`);
    else lineEdits.push({ ...e, i: j });
  }

  const marks: TranscriptRevision['marks'] = [];
  for (const m of rev.marks) {
    if (appliedMark(m)) continue;
    if (!m.word) {
      marks.push(m);
      continue;
    }
    const j = locate(base, m.word.i, m.word.text, m.word.start);
    if (j !== null) marks.push({ ...m, word: { ...m.word, i: j } });
    else {
      // the note still says what to do at that moment: kept, without the word it no longer names
      const { word, ...rest } = m;
      marks.push(rest);
      dropped.push(`the word #${word.i} "${word.text}" on the mark at ${clock(m.at)} (the mark is kept)`);
    }
  }

  const ref = (w: RangeWord | undefined) => {
    if (!w) return undefined;
    const j = locate(base, w.i, w.text, w.start);
    return j === null ? undefined : { ...w, i: j };
  };
  const missingRanges = (rev.missingRanges ?? [])
    .filter(r => !appliedRange(r))
    .map(r => {
      const after = ref(r.after);
      const beforeWord = ref(r.before);
      const inside = (r.inside ?? []).map(ref).filter((w): w is RangeWord => !!w);
      const { after: _a, before: _b, inside: _i, ...rest } = r;
      return { ...rest, ...(after ? { after } : {}), ...(beforeWord ? { before: beforeWord } : {}), ...(inside.length ? { inside } : {}) };
    });

  return { revision: { ...rev, marks, timings, deleted, rewrites, lineMoves, lineEdits, missingRanges }, dropped };
}

/** The message for edits left out: how many, and the first few. */
export function droppedText(id: string, dropped: string[]): string {
  const shown = dropped.slice(0, 4).join('; ');
  const more = dropped.length > 4 ? `; and ${dropped.length - 4} more` : '';
  return `${dropped.length} edit${dropped.length === 1 ? '' : 's'} in ${id} no longer match the transcript (it changed since) and were left out: ${shown}${more}.`;
}
