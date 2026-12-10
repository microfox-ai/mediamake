/*
 * The references the Transcript Cleaner shows beside a song while it is cleaned: its written lyrics and the captions
 * someone made of it. Neither is the truth (written lyrics can miss sung words, captions are closer but not perfect):
 * they're there to check heard words against, and nothing here changes the transcript or a revision.
 *
 * - Written lyrics come from the song's folder (see references.ts): parsed into stanzas here, and lined up with the
 *   transcript's lines (by their words, in order), so the line being sung lights its written line.
 * - Captions come from <audio stem>.captions.json beside the transcript: a MediaMake transcription's captions (each
 *   with its text and times), with the offset that lines its times up with this audio.
 */

/** A line of the written lyrics. `label` is a section heading such as [Chorus]: shown, never lined up. */
export interface WrittenLine {
  /** Its place among the written lines, from 0. */
  n: number;
  /** Its stanza, from 0 (blank lines part stanzas). */
  stanza: number;
  text: string;
  label: boolean;
}

export interface WrittenLyrics {
  /** The file they came from, e.g. "lyrics.txt" or "distrokid-details.json". */
  source: string;
  lines: WrittenLine[];
}

/** One caption, its times on this audio (the file's times plus its offset). */
export interface CaptionLine {
  n: number;
  text: string;
  start: number;
  end: number;
}

export interface Captions {
  source: string;
  lines: CaptionLine[];
  /** False when the captions' times don't line up with this audio: the text shows, nothing is lit by time. */
  timed: boolean;
  /** The user corrected these captions in MediaMake (when the file says). */
  edited?: boolean;
}

/** <audio stem>.captions.json: captions beside a transcript. */
export const CAPTIONS_SUFFIX = '.captions.json';

const LABEL = /^\s*\[[^\]]*\]\s*$/;

/** Written lyrics as text, line by line: blank lines part the stanzas, a line in square brackets is a section label. */
export function parseLyrics(text: string): WrittenLine[] {
  const lines: WrittenLine[] = [];
  let stanza = 0;
  let gap = false;
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const t = raw.trim();
    if (!t) {
      gap = lines.length > 0;
      continue;
    }
    if (gap) stanza++;
    gap = false;
    lines.push({ n: lines.length, stanza, text: t, label: LABEL.test(t) });
  }
  return lines;
}

const stemOf = (file: string) => (file.split(/[\\/]/).pop() ?? file).replace(/\.[^.]+$/, '');
const same = (a: string, b: string) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();

/**
 * The written lyrics a distrokid-details.json holds for one track: a single's object, or, in an album's list (one entry
 * per track), the entry whose audioFile has the transcript's stem. An object that names another track's audio gives none.
 */
export function detailsLyrics(details: unknown, stem: string): string | null {
  const entries = Array.isArray(details) ? details : details && typeof details === 'object' ? [details] : [];
  const records = entries.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object');
  const named = records.filter(e => typeof e.audioFile === 'string' && e.audioFile);
  const mine = records.find(e => typeof e.audioFile === 'string' && same(stemOf(e.audioFile), stem));
  // a list must name the track; a single object may leave its audio out
  const pick = mine ?? (!Array.isArray(details) && records.length === 1 && !named.length ? records[0] : null);
  const text = pick?.plainLyrics;
  return typeof text === 'string' && text.trim() ? text : null;
}

/**
 * A line's words for comparing: lowercase, without punctuation or apostrophes, and every run of one letter held as one
 * ("cleeeear" and "clear" are the same word; so are "need" and "ned", on both sides). Letters of any script count.
 */
export function wordsForMatch(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’‘`]/g, '')
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .map(w => w.replace(/(.)\1+/gu, '$1'));
}

/** A line's letter pairs (its words run together, so spaces and dashes don't count), and how many. */
interface Pairs {
  map: Map<string, number>;
  size: number;
}

function pairsOf(words: string[]): Pairs {
  const chars = [...words.join('')];
  const map = new Map<string, number>();
  if (chars.length === 1) map.set(chars[0], 1);
  for (let k = 0; k + 1 < chars.length; k++) {
    const p = chars[k] + chars[k + 1];
    map.set(p, (map.get(p) ?? 0) + 1);
  }
  return { map, size: chars.length === 1 ? 1 : Math.max(0, chars.length - 1) };
}

/** A heard line this long (in letter pairs) or longer may match a written line it is only part of (a line sung in two halves). */
const PART_FROM = 8;
/** What being part of a written line counts for, against matching it whole. */
const PART_WEIGHT = 0.85;

/** `part`: the heard line may be only part of the written one (against one written line, never several run together). */
function like(heard: Pairs, written: Pairs, part: boolean): number {
  const total = heard.size + written.size;
  if (!total) return 0;
  let common = 0;
  for (const [p, n] of heard.map) common += Math.min(n, written.map.get(p) ?? 0);
  const whole = (2 * common) / total;
  return part && heard.size >= PART_FROM ? Math.max(whole, (PART_WEIGHT * common) / heard.size) : whole;
}

/**
 * How alike a heard line is to a written one, 0 to 1: the share of letter pairs they have in common, or, for a heard line
 * that is long enough, how much of it the written line holds (a little less than a whole match).
 */
export function likeness(heard: string[], written: string[]): number {
  return like(pairsOf(heard), pairsOf(written), true);
}

/** A heard line and a written one (or two or three written lines in a row, when the heard line runs them together) match from this likeness. */
const MATCH_FROM = 0.5;
/** What a match is worth over leaving a line unmatched: likeness less this. */
const MATCH_COST = 0.4;
/** What matching the written line the heard line before matched, again, costs over a fresh one. */
const SHARE_COST = 0.02;
/** For a heard line that starts the written line it starts, or goes on with the one it goes on with (a tie-breaker). */
const ORDER_BONUS = 0.01;
const MAX_SPAN = 3;

/**
 * Lines the heard lines (the transcript's, in order) up with the written ones: for each heard line, the written lines it
 * matches, or none. Both go forwards together, so a chorus sung four times finds its own four written choruses. A
 * written line may take several heard lines (a line split in two, or sung twice where it's written once), and a heard
 * line may run up to three written lines together. Lines sung but not written (ad-libs, a hook) match none.
 */
export function alignLines(heard: string[], written: string[]): number[][] {
  const n = heard.length;
  const m = written.length;
  const hw = heard.map(wordsForMatch);
  const h = hw.map(pairsOf);
  const w = written.map(wordsForMatch);
  // span[s][k - 1]: written lines s to s + k - 1 run together
  const span = w.map((_, s) => Array.from({ length: Math.min(MAX_SPAN, m - s) }, (_, k) => pairsOf(w.slice(s, s + k + 1).flat())));
  const NONE = -Infinity;
  // best[i][c]: the best score for the heard lines before i, written lines before c taken (the last match ended on c - 1)
  const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(NONE));
  const from: Array<Array<{ c: number; s: number; k: number } | null>> = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  best[0][0] = 0;
  const relax = (i: number, c: number, score: number, step: { c: number; s: number; k: number }) => {
    if (score > best[i][c]) {
      best[i][c] = score;
      from[i][c] = step;
    }
  };
  // heard line i matching written lines s to s + k - 1, from a score of `base` at state `c`. A heard line that begins
  // as the written line begins starts it, and one that doesn't goes on with it: with a hook sung at the start of every
  // line ("Break out of the pack / never looking back / Break out of the pack / let the system crack"), each hook goes
  // with the line it starts, not the one before.
  const match = (i: number, s: number, base: number, c: number, again: boolean) => {
    const starts = hw[i][0] === w[s][0];
    const order = starts !== again ? ORDER_BONUS : 0;
    for (let k = 1; k <= span[s].length; k++) {
      if (!w[s + k - 1].length) break;
      const alike = like(h[i], span[s][k - 1], k === 1);
      if (alike >= MATCH_FROM) relax(i + 1, s + k, base + alike - MATCH_COST + order, { c, s, k });
    }
  };
  for (let i = 0; i < n; i++) {
    // the best state that lets a fresh match start at c (any state up to c)
    let carry = NONE;
    let carryAt = -1;
    for (let c = 0; c <= m; c++) {
      const here = best[i][c];
      if (here > carry) {
        carry = here;
        carryAt = c;
      }
      if (here !== NONE) {
        // heard line i left unmatched
        relax(i + 1, c, here, { c, s: -1, k: 0 });
        // or matching the written line the last match ended on, again: a line split in two, or sung twice
        if (c > 0 && h[i].size) match(i, c - 1, here - SHARE_COST, c, true);
      }
      if (c < m && carry !== NONE && h[i].size) match(i, c, carry, carryAt, false);
    }
  }
  let c = 0;
  for (let k = 1; k <= m; k++) if (best[n][k] > best[n][c]) c = k;
  const out: number[][] = Array.from({ length: n }, () => []);
  for (let i = n; i > 0; i--) {
    const step = from[i][c];
    if (!step) break;
    if (step.s >= 0) out[i - 1] = Array.from({ length: step.k }, (_, k) => step.s + k);
    c = step.c;
  }
  return out;
}

/** For each written line, the heard lines that match it (the other way round from alignLines). */
export function heardByWritten(matches: number[][], written: number): number[][] {
  const out: number[][] = Array.from({ length: written }, () => []);
  matches.forEach((ws, i) => ws.forEach(n => out[n]?.push(i)));
  return out;
}

/** A written line in pieces, each word with whether the heard words matched with it lack it. */
export function markUnheard(text: string, heard: string[]): Array<{ text: string; unheard: boolean }> {
  const have = new Set(wordsForMatch(heard.join(' ')));
  return text
    .split(/(\s+)/)
    .filter(Boolean)
    .map(piece => {
      const words = wordsForMatch(piece);
      return { text: piece, unheard: words.length > 0 && words.some(x => !have.has(x)) };
    });
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Captions from a captions file: { captions: [{ text, start, end }], offset } (the captions' own times; the offset, in
 * seconds, is added to line them up with this audio, and is null when they don't line up), or a MediaMake transcription
 * as it downloads (captions with absoluteStart and absoluteEnd, no offset).
 */
export function captionsOf(data: unknown, source: string): Captions | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const list = Array.isArray(d.captions) ? d.captions : null;
  if (!list) return null;
  const offset = d.offset === null ? null : (num(d.offset) ?? 0);
  const lines: CaptionLine[] = [];
  for (const c of list) {
    if (!c || typeof c !== 'object') continue;
    const r = c as Record<string, unknown>;
    const text = typeof r.text === 'string' ? r.text.trim() : '';
    const start = num(r.absoluteStart) ?? num(r.start);
    const end = num(r.absoluteEnd) ?? num(r.end) ?? start;
    if (!text || start === null || end === null) continue;
    lines.push({ n: 0, text, start: start + (offset ?? 0), end: Math.max(start, end) + (offset ?? 0) });
  }
  if (!lines.length) return null;
  lines.sort((a, b) => a.start - b.start).forEach((l, n) => (l.n = n));
  const src = d.source && typeof d.source === 'object' ? (d.source as Record<string, unknown>) : null;
  const edited = typeof src?.edited === 'boolean' ? src.edited : undefined;
  return { source, lines, timed: offset !== null, edited };
}

/** The caption sung at `t` (`live`), else the last one before it; n is -1 before the first. */
export function captionAt(lines: CaptionLine[], t: number): { n: number; live: boolean } {
  let at = -1;
  for (const l of lines) {
    if (l.start > t) break;
    at = l.n;
  }
  return { n: at, live: at >= 0 && t < lines[at].end };
}
