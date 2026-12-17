import type { Editor, Range } from '@tiptap/core';

/** What the menu needs to know about the writer's AI connection (Continue writing is offered only when it is on). */
export interface SlashAi {
  enabled: () => boolean;
  /** Streams a continuation for the text before and after the cursor. Resolves with the final text ('' when none). */
  request: (before: string, after: string, signal: AbortSignal, partial: (text: string) => void) => Promise<string>;
}

/** How an item changes the Markdown source: `text` replaces the typed "/word"; the cursor lands `cursor` characters in (default: the end). */
export interface MdInsert { text: string; cursor?: number }

export interface SlashItem {
  id: string; title: string; hint: string; keywords: string; group: string; icon: string;
  /** Markdown mode: a text snippet, or 'ai'. */
  md: MdInsert | 'ai';
  /** Preview mode: an editor command, or 'ai'. */
  preview: ((editor: Editor, range: Range) => void) | 'ai';
  /** Only offered while this is true. */
  when?: (ai: SlashAi | null) => boolean;
}

const TABLE_SOURCE = '| Column 1 | Column 2 |\n|---|---|\n| Cell | Cell |';
const longDate = () => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
const shortTime = () => new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export const SLASH_ITEMS: SlashItem[] = [
  { id: 'text', group: 'Basic blocks', icon: '¶', title: 'Text', hint: 'Plain paragraph', keywords: 'paragraph text p plain', md: { text: '' }, preview: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
  { id: 'h1', group: 'Basic blocks', icon: 'H1', title: 'Heading 1', hint: 'Big section heading', keywords: 'h1 title heading chapter', md: { text: '# ' }, preview: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
  { id: 'h2', group: 'Basic blocks', icon: 'H2', title: 'Heading 2', hint: 'Medium heading', keywords: 'h2 heading section scene', md: { text: '## ' }, preview: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
  { id: 'h3', group: 'Basic blocks', icon: 'H3', title: 'Heading 3', hint: 'Small heading', keywords: 'h3 heading verse', md: { text: '### ' }, preview: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
  { id: 'bullets', group: 'Lists', icon: '•', title: 'Bulleted list', hint: 'A simple list', keywords: 'bullet ul list', md: { text: '- ' }, preview: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { id: 'numbers', group: 'Lists', icon: '1.', title: 'Numbered list', hint: 'A list with numbers', keywords: 'number ol ordered list', md: { text: '1. ' }, preview: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { id: 'todo', group: 'Lists', icon: '☑', title: 'To-do list', hint: 'Track things with checkboxes', keywords: 'todo task checkbox check checklist', md: { text: '- [ ] ' }, preview: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
  { id: 'quote', group: 'Media and structure', icon: '“', title: 'Quote', hint: 'Set a passage apart', keywords: 'blockquote quote epigraph', md: { text: '> ' }, preview: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { id: 'callout', group: 'Media and structure', icon: '!', title: 'Callout', hint: 'A highlighted note to yourself', keywords: 'callout note aside tip todo remember', md: { text: '> **Note:** ', cursor: 12 }, preview: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().insertContent([{ type: 'text', text: 'Note:', marks: [{ type: 'bold' }] }, { type: 'text', text: ' ' }]).run() },
  { id: 'code', group: 'Media and structure', icon: '</>', title: 'Code block', hint: 'Monospaced text', keywords: 'code pre fence', md: { text: '```\n\n```', cursor: 4 }, preview: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
  { id: 'table', group: 'Media and structure', icon: '▦', title: 'Table', hint: 'Rows and columns (Markdown)', keywords: 'table grid rows columns', md: { text: TABLE_SOURCE }, preview: (e, r) => e.chain().focus().deleteRange(r).insertContent({ type: 'rawBlock', content: [{ type: 'text', text: TABLE_SOURCE }] }).run() },
  { id: 'divider', group: 'Media and structure', icon: '—', title: 'Divider', hint: 'A horizontal rule', keywords: 'hr rule divider line separator break scene', md: { text: '---\n' }, preview: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
  { id: 'link', group: 'Insert', icon: '↗', title: 'Link', hint: 'A web link', keywords: 'link url href anchor', md: { text: '[link text](https://)', cursor: 1 }, preview: (e, r) => e.chain().focus().deleteRange(r).insertContent({ type: 'text', text: 'link text', marks: [{ type: 'link', attrs: { href: 'https://' } }] }).run() },
  { id: 'today', group: 'Insert', icon: '□', title: 'Today’s date', hint: longDate(), keywords: 'today date day now calendar', md: { text: longDate() }, preview: (e, r) => e.chain().focus().deleteRange(r).insertContent(longDate()).run() },
  { id: 'now', group: 'Insert', icon: '◷', title: 'Current time', hint: shortTime(), keywords: 'now time clock hour', md: { text: shortTime() }, preview: (e, r) => e.chain().focus().deleteRange(r).insertContent(shortTime()).run() },
  { id: 'continue', group: 'AI', icon: '✦', title: 'Continue writing', hint: 'Let the AI carry on from here', keywords: 'ai continue write generate next more autocomplete', md: 'ai', preview: 'ai', when: (ai) => !!ai?.enabled() },
];

/** Items matching what was typed after the "/" (title or keywords), hiding those that are not available right now. */
export const filterSlash = (q: string, ai: SlashAi | null = null): SlashItem[] => {
  const s = q.trim().toLowerCase();
  return SLASH_ITEMS.filter((i) => (!i.when || i.when(ai)) && (!s || i.title.toLowerCase().includes(s) || i.keywords.includes(s) || i.id.startsWith(s)));
};

/** Draws the grouped list. Shared by the Preview and Markdown menus so they look and behave the same. */
export interface MenuHandle { update(items: SlashItem[], rect: DOMRect | null | undefined): void; move(delta: number): void; current(): SlashItem | undefined; close(): void }
export function openSlashMenu(initial: SlashItem[], rect: DOMRect | null | undefined, pick: (i: SlashItem) => void): MenuHandle {
  const el = document.createElement('div'); el.className = 'wp-slash'; el.setAttribute('role', 'listbox'); el.dataset.testid = 'slash-menu';
  document.body.appendChild(el);
  let items = initial; let idx = 0;
  const paint = (r: DOMRect | null | undefined) => {
    el.replaceChildren();
    if (!items.length) { const n = document.createElement('div'); n.className = 'wp-slash-none'; n.textContent = 'No match. Keep typing, or press Esc.'; el.appendChild(n); }
    let group = '';
    items.forEach((it, i) => {
      if (it.group !== group) { group = it.group; const h = document.createElement('div'); h.className = 'wp-slash-head'; h.textContent = group; el.appendChild(h); }
      const b = document.createElement('button'); b.type = 'button'; b.dataset.active = String(i === idx); b.setAttribute('role', 'option');
      const ico = document.createElement('span'); ico.className = 'wp-slash-ico'; ico.textContent = it.icon;
      const text = document.createElement('span'); const t = document.createElement('span'); t.className = 'wp-slash-t'; t.textContent = it.title;
      const small = document.createElement('small'); small.textContent = it.hint; text.append(t, small); b.append(ico, text);
      b.onmousedown = (e) => { e.preventDefault(); pick(it); };
      b.onmouseenter = () => { if (idx !== i) { idx = i; el.querySelectorAll('button').forEach((x, n) => { (x as HTMLElement).dataset.active = String(n === i); }); } };
      el.appendChild(b);
    });
    if (r) {
      // Opens below the cursor when there is room, otherwise above it. Never over the line being typed, never under the status bar.
      const below = window.innerHeight - r.bottom - 40; const above = r.top - 12; const flip = below < 220 && above > below;
      el.style.maxHeight = `${Math.max(140, Math.min(320, flip ? above : below))}px`;
      el.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 296))}px`;
      if (flip) { el.style.top = 'auto'; el.style.bottom = `${window.innerHeight - r.top + 6}px`; } else { el.style.bottom = 'auto'; el.style.top = `${r.bottom + 6}px`; }
    }
    el.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  paint(rect);
  return {
    update(next, r) { items = next; idx = Math.min(idx, Math.max(0, items.length - 1)); paint(r); },
    move(d) { if (!items.length) return; idx = (idx + d + items.length) % items.length; paint(null); },
    current: () => items[idx],
    close: () => el.remove(),
  };
}
