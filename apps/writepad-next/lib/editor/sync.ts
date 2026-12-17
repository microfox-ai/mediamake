import type { Editor, JSONContent } from '@tiptap/core';
import type { Core } from '../core/types';

/**
 * Block-preserving Markdown <-> Preview sync.
 *
 * The Markdown string is the only source of truth. On load it is cut into
 * top-level blocks with exact source ranges (Rust). Each block that survives an
 * exact round trip through the editor schema becomes an editable node; every
 * other block becomes a raw (source) block. On save, a block that was not edited
 * is written back from its ORIGINAL text, along with the exact blank lines
 * around it. Only edited or new blocks are re-serialized. Opening Preview and
 * saving without edits is therefore byte-identical, and `loadPreview` proves it
 * before showing the editor.
 */

export interface SyncState {
  md: string;
  eol: '\n' | '\r\n';
  /** Original source text of each block (verbatim). */
  src: string[];
  /** gaps[i] = text between block i-1 and block i (gaps[0] = text before the first block). */
  gaps: string[];
  /** Text after the last block. */
  tail: string;
  kinds: ('md' | 'raw' | 'meta')[];
  /** Normalised JSON of each editable block as loaded (null for raw/meta). Used to detect edits. */
  orig: (string | null)[];
}

export interface Composed { markdown: string; changed: number[]; added: number }

const SUPPORTED = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock', 'horizontalRule']);
const enc = new TextEncoder();
const dec = new TextDecoder();
const lf = (s: string) => s.replace(/\r\n/g, '\n');

type Manager = { parse(md: string): JSONContent; serialize(doc: JSONContent): string };
const managerOf = (editor: Editor) => (editor as unknown as { markdown: Manager }).markdown;

const stripBid = (n: JSONContent): JSONContent => {
  const { bid: _b, ...attrs } = (n.attrs ?? {}) as Record<string, unknown>;
  return { ...n, attrs: Object.keys(attrs).length ? attrs : undefined };
};
const fingerprint = (n: JSONContent) => JSON.stringify(stripBid(n));

/** Cuts `md` into blocks and builds the editor document. Does not touch the editor. */
export function buildDoc(editor: Editor, core: Core, md: string): { doc: JSONContent; state: SyncState } {
  const manager = managerOf(editor);
  const bytes = enc.encode(md);
  const blocks = core.splitBlocks(md);
  const slice = (s: number, e: number) => dec.decode(bytes.subarray(s, e));
  const state: SyncState = { md, eol: md.includes('\r\n') ? '\r\n' : '\n', src: [], gaps: [], tail: '', kinds: [], orig: [] };
  const content: JSONContent[] = [];
  let pos = 0;
  blocks.forEach((b, i) => {
    state.gaps.push(slice(pos, b.start));
    const src = slice(b.start, b.end);
    state.src.push(src);
    pos = b.end;
    if (b.kind === 'metadata') {
      state.kinds.push('meta');
      content.push({ type: 'frontMatter', attrs: { src, bid: i } });
      return;
    }
    const text = lf(src);
    let node: JSONContent | null = null;
    try {
      const parsed = manager.parse(text);
      const only = parsed.content?.length === 1 ? parsed.content[0] : null;
      if (only && SUPPORTED.has(only.type ?? '') && lf(manager.serialize({ type: 'doc', content: [only] })) === text) node = only;
    } catch { /* falls back to a raw block */ }
    if (node) {
      state.kinds.push('md');
      content.push({ ...node, attrs: { ...(node.attrs ?? {}), bid: i } });
    } else {
      state.kinds.push('raw');
      content.push({ type: 'rawBlock', attrs: { bid: i }, content: text ? [{ type: 'text', text }] : undefined });
    }
  });
  state.tail = slice(pos, bytes.length);
  if (!content.length) content.push({ type: 'paragraph' });
  return { doc: { type: 'doc', content }, state };
}

/** Records the editor's own normalised JSON of each editable block, as loaded. */
export function capture(state: SyncState, editorJson: JSONContent) {
  state.orig = state.src.map(() => null);
  for (const n of editorJson.content ?? []) {
    const bid = (n.attrs as { bid?: number | null } | undefined)?.bid;
    if (typeof bid === 'number' && state.kinds[bid] === 'md' && state.orig[bid] === null) state.orig[bid] = fingerprint(n);
  }
}

const textOf = (n: JSONContent) => (n.content ?? []).map((c) => c.text ?? '').join('');

/** Turns the editor's document back into Markdown, touching only edited blocks. */
export function compose(editor: Editor, state: SyncState, editorJson: JSONContent = editor.getJSON()): Composed {
  const manager = managerOf(editor);
  const toEol = (s: string) => (state.eol === '\r\n' ? lf(s).replace(/\n/g, '\r\n') : s);
  const seen = new Set<number>();
  const pieces: { text: string; bid: number | null }[] = [];
  const changed: number[] = [];
  let added = 0;

  for (const node of editorJson.content ?? []) {
    const raw = (node.attrs as { bid?: number | null } | undefined)?.bid;
    const bid = typeof raw === 'number' && raw >= 0 && raw < state.src.length && !seen.has(raw) ? raw : null;
    if (bid !== null) seen.add(bid);

    let text: string;
    let unchanged = false;
    if (node.type === 'frontMatter') {
      text = bid !== null ? state.src[bid] : String((node.attrs as { src?: string }).src ?? '');
      unchanged = bid !== null;
    } else if (node.type === 'rawBlock') {
      const own = toEol(textOf(node));
      unchanged = bid !== null && state.kinds[bid] === 'raw' && own === state.src[bid];
      text = unchanged ? state.src[bid!] : own;
    } else {
      unchanged = bid !== null && state.kinds[bid] === 'md' && state.orig[bid] === fingerprint(node);
      text = unchanged ? state.src[bid!] : toEol(manager.serialize({ type: 'doc', content: [stripBid(node)] }).replace(/\n+$/, ''));
    }
    // Tiptap keeps an empty paragraph at the end; it has no Markdown form.
    if (!unchanged && text.trim() === '' && node.type === 'paragraph') { continue; }
    if (!unchanged) { if (bid !== null) changed.push(bid); else added++; }
    pieces.push({ text, bid });
  }

  if (!pieces.length) return { markdown: state.src.length ? '' : state.md, changed, added };

  const dflt = state.eol + state.eol;
  let out = pieces[0].bid === 0 ? state.gaps[0] : '';
  pieces.forEach((p, i) => {
    if (i > 0) {
      const prev = pieces[i - 1];
      out += prev.bid !== null && p.bid === prev.bid + 1 ? state.gaps[p.bid] : dflt;
    }
    out += p.text;
  });
  out += state.src.length ? state.tail : state.eol;
  return { markdown: out, changed, added };
}

export type PreviewLoad = { ok: true; state: SyncState } | { ok: false; reason: string };

/**
 * Loads Markdown into the Preview editor and PROVES that saving it unedited
 * gives back the identical string. If it cannot, Preview is refused (the caller
 * keeps the user in Markdown mode) rather than risking a rewrite.
 */
export function loadPreview(editor: Editor, core: Core, md: string): PreviewLoad {
  try {
    const { doc, state } = buildDoc(editor, core, md);
    editor.commands.setContent(doc, { emitUpdate: false });
    capture(state, editor.getJSON());
    const back = compose(editor, state).markdown;
    if (back !== md) return { ok: false, reason: 'Preview could not reproduce this document exactly, so it stays in Markdown mode.' };
    return { ok: true, state };
  } catch (e) {
    return { ok: false, reason: `Preview could not open this document (${(e as Error).message}).` };
  }
}
