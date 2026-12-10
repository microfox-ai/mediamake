import { changeCount } from './transcript';
import type { MissingRange, Mark, TranscriptFile, TranscriptRevision } from './types';

/*
 * A revision written into its transcript, the way Claude applies one from "Copy for Claude": for a song opened from the
 * Cloud Library, where there is no folder for Claude to change, "Save to Library" does it on the screen. The format stays
 * the one the Cleaner reads: `words` with type word/spacing, stanza and line, `check`, `source` and the rest kept as they
 * are. What can be written by rule is: word times, rewrites (a rewrite of several words splits the word's time between
 * them), line moves (with the check entries moved along) and deletions (each word with the spacing entry after it,
 * last). Marks and missing stretches are the user's words for someone to act on: they are left for the next revision.
 */

type Entry = TranscriptFile['words'][number] & Record<string, unknown>;
type Doc = TranscriptFile & Record<string, unknown>;

export interface Applied {
  /** The transcript with the revision's edits in it. */
  doc: Doc;
  /** What was written, by kind. */
  counts: { timings: number; rewrites: number; lineMoves: number; deleted: number; checks: number };
  /** Edits whose word no longer reads as the revision says (the transcript changed): left out, in words. */
  skipped: string[];
  /** What a rule can't write: kept for the next revision. */
  left: { marks: Mark[]; missingRanges: MissingRange[] };
}

const placeKey = (stanza?: number, line?: number) => `${stanza ?? ''}.${line ?? ''}`;

function setPlace(e: Entry, stanza?: number, line?: number) {
  if (stanza === undefined) delete e.stanza;
  else e.stanza = stanza;
  if (line === undefined) delete e.line;
  else e.line = line;
}

/** The provenance note a word keeps for its times (the GIZ transcripts' `timing`), when it has one. */
const timedByHand = (day: string) => `set by hand in the Transcript Cleaner (${day})`;

/**
 * The transcript `doc` with `rev` written into it. Word numbers are the revision's (#i among type "word" entries, as
 * the file was when the edits were made: rebase a revision onto a changed file first). `now` dates the times moved by
 * hand.
 */
export function applyRevision(given: TranscriptFile, rev: TranscriptRevision, now = new Date()): Applied {
  const doc = given as Doc;
  const day = now.toISOString().slice(0, 10);
  const entries: Entry[] = (doc.words ?? []).map(w => ({ ...w }) as Entry);
  // where word #i is among the entries
  const at: number[] = [];
  entries.forEach((e, k) => {
    if ((e.type ?? 'word') === 'word') at.push(k);
  });
  const skipped: string[] = [];
  const counts = { timings: 0, rewrites: 0, lineMoves: 0, deleted: 0, checks: 0 };
  const touched = new Set<number>();
  const wordAt = (i: number, text: string, what: string): Entry | null => {
    const e = at[i] === undefined ? null : entries[at[i]];
    if (e && e.text === text) return e;
    skipped.push(`${what} #${i} "${text}"`);
    return null;
  };

  for (const t of rev.timings ?? []) {
    const e = wordAt(t.i, t.text, 'the time of');
    if (!e) continue;
    e.start = t.to.start;
    e.end = t.to.end;
    if (typeof e.timing === 'string') e.timing = timedByHand(day);
    touched.add(at[t.i]);
    counts.timings++;
  }

  // line moves: each word's stanza and line, and the transcript's check entries stay with the words they are about
  const moved = new Map<number, { from: string; stanza?: number; line?: number; start: number }>();
  for (const m of rev.lineMoves ?? []) {
    const e = wordAt(m.i, m.text, 'moving');
    if (!e) continue;
    moved.set(m.i, { from: placeKey(e.stanza, e.line), stanza: m.to.stanza, line: m.to.line, start: Number(e.start) });
    setPlace(e, m.to.stanza, m.to.line);
    counts.lineMoves++;
  }
  let check = doc.check;
  if (moved.size && Array.isArray(doc.check)) {
    // the words each line had before the moves, with where they went
    const wordsOn = new Map<string, { i: number; start: number }[]>();
    at.forEach((k, i) => {
      const e = entries[k];
      const from = moved.get(i)?.from ?? placeKey(e.stanza, e.line);
      const list = wordsOn.get(from) ?? [];
      list.push({ i, start: Number(e.start) });
      wordsOn.set(from, list);
    });
    check = doc.check.map(c => {
      const words = wordsOn.get(placeKey(c.stanza, c.line)) ?? [];
      if (!words.length) return c;
      // the check is about the line its first word starts (or the word nearest its time, when it names one)
      const first = c.at === undefined ? words[0] : words.reduce((a, b) => (Math.abs(b.start - c.at!) < Math.abs(a.start - c.at!) ? b : a));
      const to = moved.get(first.i);
      if (!to) return c;
      counts.checks++;
      const next = { ...c };
      if (to.stanza === undefined) delete next.stanza;
      else next.stanza = to.stanza;
      if (to.line === undefined) delete next.line;
      else next.line = to.line;
      return next;
    });
  }

  // rewrites: new text, times kept; several words share the word's time, with a spacing entry between each two
  const replace = new Map<number, Entry[]>();
  for (const r of rev.rewrites ?? []) {
    const e = wordAt(r.i, r.from, 'rewriting');
    if (!e) continue;
    const parts = r.to.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) continue;
    counts.rewrites++;
    touched.add(at[r.i]);
    if (parts.length === 1) {
      e.text = parts[0];
      continue;
    }
    const start = Number(e.start);
    const span = (Number(e.end) - start) / parts.length;
    const round = (n: number) => Math.round(n * 1000) / 1000;
    const out: Entry[] = [];
    parts.forEach((text, n) => {
      const s = round(start + span * n);
      const end = n === parts.length - 1 ? Number(e.end) : round(start + span * (n + 1));
      if (n) out.push({ text: ' ', start: s, end: s, type: 'spacing' });
      out.push({ ...e, text, start: s, end });
    });
    replace.set(at[r.i], out);
  }

  // deletions last: the word and the spacing entry after it (before it, for the last word)
  const gone = new Set<number>();
  for (const d of rev.deleted ?? []) {
    const e = wordAt(d.i, d.text, 'deleting');
    if (!e) continue;
    const k = at[d.i];
    gone.add(k);
    replace.delete(k);
    counts.deleted++;
    if (entries[k + 1]?.type === 'spacing' && !gone.has(k + 1)) gone.add(k + 1);
    else if (entries[k - 1]?.type === 'spacing' && !gone.has(k - 1)) gone.add(k - 1);
    touched.add(k);
  }

  const words: Entry[] = [];
  const fresh = new Set<Entry>();
  entries.forEach((e, k) => {
    if (gone.has(k)) return;
    const list = replace.get(k) ?? [e];
    for (const x of list) {
      words.push(x);
      if (touched.has(k) || touched.has(k - 1) || touched.has(k + 1) || gone.has(k - 1) || gone.has(k + 1)) fresh.add(x);
    }
  });
  // a spacing entry next to a word that moved, changed or went runs from the word before it to the word after it
  words.forEach((e, k) => {
    if (e.type !== 'spacing' || !fresh.has(e)) return;
    const prev = words.slice(0, k).reverse().find(x => (x.type ?? 'word') === 'word');
    const next = words.slice(k + 1).find(x => (x.type ?? 'word') === 'word');
    if (prev) e.start = Number(prev.end);
    if (next) e.end = Math.max(Number(e.start), Number(next.start));
  });

  const out: Doc = { ...doc, words };
  if (check !== undefined) out.check = check;
  if (typeof doc.text === 'string') out.text = words.map(w => w.text).join('');
  return {
    doc: out,
    counts,
    skipped,
    left: { marks: rev.marks ?? [], missingRanges: rev.missingRanges ?? [] },
  };
}

/** How many of a revision's changes a save can write into the transcript (all but marks and missing stretches). */
export function writableCount(rev: TranscriptRevision | null): number {
  if (!rev) return 0;
  return changeCount(rev) - rev.marks.length - (rev.missingRanges?.length ?? 0);
}

/** The transcript as text, laid out like the file it came from (its indent, a newline at the end or not). */
export function transcriptText(doc: unknown, like?: string): string {
  const second = like?.split('\n', 2)[1];
  const indent = like === undefined ? 2 : second ? (/^ +/.exec(second)?.[0].length ?? 0) : 0;
  return JSON.stringify(doc, null, indent || undefined) + (like === undefined || like.endsWith('\n') ? '\n' : '');
}
