import { Extension, type Editor, type Range } from '@tiptap/core';
import Suggestion from '@tiptap/suggestion';

interface Item { title: string; hint: string; keywords: string; run: (editor: Editor, range: Range) => void }

const ITEMS: Item[] = [
  { title: 'Text', hint: 'Plain paragraph', keywords: 'paragraph text p', run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
  { title: 'Heading 1', hint: 'Big section heading', keywords: 'h1 title heading', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
  { title: 'Heading 2', hint: 'Medium heading', keywords: 'h2 heading', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
  { title: 'Heading 3', hint: 'Small heading', keywords: 'h3 heading', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
  { title: 'Bulleted list', hint: 'A simple list', keywords: 'bullet ul list', run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { title: 'Numbered list', hint: 'A list with numbers', keywords: 'number ol ordered list', run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { title: 'Quote', hint: 'Set a passage apart', keywords: 'blockquote quote', run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { title: 'Code block', hint: 'Monospaced text', keywords: 'code pre', run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
  { title: 'Divider', hint: 'A horizontal rule', keywords: 'hr rule divider line separator', run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
];

export const filterSlash = (q: string) => { const s = q.toLowerCase(); return ITEMS.filter((i) => !s || i.title.toLowerCase().includes(s) || i.keywords.includes(s)); };

/** Notion-style "/" menu. A small DOM popup; Arrow keys + Enter, Esc to close. */
export const SlashCommand = Extension.create({
  name: 'slashCommand',
  addProseMirrorPlugins() {
    return [Suggestion<Item, Item>({
      editor: this.editor, char: '/', startOfLine: false,
      items: ({ query }) => filterSlash(query),
      command: ({ editor, range, props }) => props.run(editor, range),
      render: () => {
        let el: HTMLDivElement | null = null; let items: Item[] = []; let idx = 0; let pick: ((i: Item) => void) | null = null;
        const paint = (rect: DOMRect | null | undefined) => {
          if (!el) return;
          el.innerHTML = '';
          if (!items.length) { el.innerHTML = '<div style="padding:8px;font-size:12px;color:#8b949e">No match</div>'; }
          items.forEach((it, i) => {
            const b = document.createElement('button'); b.type = 'button'; b.dataset.active = String(i === idx);
            b.innerHTML = `<span><span></span><small></small></span>`;
            (b.querySelector('span span') as HTMLElement).textContent = it.title; (b.querySelector('small') as HTMLElement).textContent = it.hint;
            b.onmousedown = (e) => { e.preventDefault(); pick?.(it); };
            el!.appendChild(b);
          });
          if (rect) { el.style.left = `${Math.min(rect.left, window.innerWidth - 250)}px`; el.style.top = `${Math.min(rect.bottom + 6, window.innerHeight - 340)}px`; }
        };
        return {
          onStart: (p) => { el = document.createElement('div'); el.className = 'wp-slash'; el.setAttribute('role', 'listbox'); document.body.appendChild(el); items = p.items; idx = 0; pick = (i) => p.command(i); paint(p.clientRect?.()); },
          onUpdate: (p) => { items = p.items; idx = Math.min(idx, Math.max(0, items.length - 1)); pick = (i) => p.command(i); paint(p.clientRect?.()); },
          onKeyDown: ({ event }) => {
            if (!items.length) return false;
            if (event.key === 'ArrowDown') { idx = (idx + 1) % items.length; paint(null); return true; }
            if (event.key === 'ArrowUp') { idx = (idx - 1 + items.length) % items.length; paint(null); return true; }
            if (event.key === 'Enter' || event.key === 'Tab') { pick?.(items[idx]); return true; }
            return false;
          },
          onExit: () => { el?.remove(); el = null; },
        };
      },
    })];
  },
});
