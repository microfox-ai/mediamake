/**
 * Reads a GitHub-style Markdown table so Preview can DRAW it. Display only: the source text is never rewritten from
 * this, so a table is saved byte for byte as it was unless the writer edits its source.
 */
export interface TableData { head: string[]; align: ('left' | 'center' | 'right' | null)[]; rows: string[][] }

/**
 * Is this the `| --- | :-: |` line under a table header? Linear time: trim, drop one outer pipe each side, split, and test each
 * cell with a regex that has no nested repetition. (The earlier single regex backtracked quadratically: a line of 100,000 spaces
 * took about 6 seconds, which would freeze the editor on a hostile or pasted document.)
 */
export function isDelimiterRow(line: string): boolean {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|')) t = t.slice(0, -1);
  if (t === '') return false;
  for (const cell of t.split('|')) if (!/^:?-+:?$/.test(cell.trim())) return false;
  return true;
}

/** Splits a row on `|` that are not escaped (`\|`) and not inside a code span. */
function cells(line: string): string[] {
  let s = line.trim(); if (s.startsWith('|')) s = s.slice(1); if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const out: string[] = []; let cur = ''; let code = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
    if (c === '`') code = !code;
    if (c === '|' && !code) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}

export function parseTable(src: string): TableData | null {
  const lines = src.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim() !== '');
  if (lines.length < 2 || !lines[0].includes('|') || !isDelimiterRow(lines[1]) || !lines[1].includes('-')) return null;
  const head = cells(lines[0]); const d = cells(lines[1]);
  if (head.length !== d.length || head.length === 0) return null;
  const align = d.map((x) => (x.startsWith(':') && x.endsWith(':') ? 'center' : x.endsWith(':') ? 'right' : x.startsWith(':') ? 'left' : null));
  const rows = lines.slice(2).map((l) => { const r = cells(l); while (r.length < head.length) r.push(''); return r.slice(0, head.length); });
  return { head, align, rows };
}

/** `code`, **bold** and *italic* inside a cell, built with DOM nodes (never innerHTML), so cell text cannot inject markup. */
function inline(parent: HTMLElement, text: string) {
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g; let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parent.append(text.slice(last, m.index));
    const t = m[0]; const el = document.createElement(t.startsWith('`') ? 'code' : t.startsWith('**') ? 'strong' : 'em');
    el.textContent = t.startsWith('**') ? t.slice(2, -2) : t.slice(1, -1); parent.append(el); last = m.index + t.length;
  }
  if (last < text.length) parent.append(text.slice(last));
}

export function buildTable(t: TableData): HTMLTableElement {
  const table = document.createElement('table'); table.className = 'wp-table';
  const row = (vals: string[], tag: 'th' | 'td') => {
    const tr = document.createElement('tr');
    vals.forEach((v, i) => { const c = document.createElement(tag); if (t.align[i]) c.style.textAlign = t.align[i]!; inline(c, v); tr.append(c); });
    return tr;
  };
  const thead = document.createElement('thead'); thead.append(row(t.head, 'th'));
  const tbody = document.createElement('tbody'); t.rows.forEach((r) => tbody.append(row(r, 'td')));
  table.append(thead, tbody);
  return table;
}
