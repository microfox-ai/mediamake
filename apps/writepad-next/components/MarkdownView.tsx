import { Fragment } from 'react';
import { parseTable } from '@/lib/editor/table-view';

/**
 * A small read-only Markdown renderer for places that only show text (a project's README card).
 * It builds React elements, never HTML strings, so nothing in a document can inject markup. It covers what writers use:
 * headings, paragraphs, lists, quotes, code, rules, tables, and bold / italic / code / links (http, https or relative only).
 */
const safeHref = (h: string) => (/^(https?:\/\/|\/|#|mailto:)/i.test(h) ? h : '#');

function inline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = []; const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0; let m: RegExpExecArray | null; let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('`')) out.push(<code key={k++}>{t.slice(1, -1)}</code>);
    else if (t.startsWith('**')) out.push(<strong key={k++}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('*')) out.push(<em key={k++}>{t.slice(1, -1)}</em>);
    else { const l = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t)!; out.push(<a key={k++} href={safeHref(l[2])} rel="noopener noreferrer">{l[1]}</a>); }
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function MarkdownView({ source, className }: { source: string; className?: string }) {
  const lines = source.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n?/, '').split('\n');
  const blocks: React.ReactNode[] = []; let i = 0; let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = /^```(.*)$/.exec(line);
    if (fence) { const buf: string[] = []; i++; while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]); i++; blocks.push(<pre key={key++}><code>{buf.join('\n')}</code></pre>); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { const L = Math.min(h[1].length, 3); const C = (`h${L}`) as 'h1'; blocks.push(<C key={key++}>{inline(h[2])}</C>); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { blocks.push(<hr key={key++} />); i++; continue; }
    if (line.startsWith('>')) { const buf: string[] = []; while (i < lines.length && lines[i].startsWith('>')) buf.push(lines[i++].replace(/^>\s?/, '')); blocks.push(<blockquote key={key++}>{inline(buf.join(' '))}</blockquote>); continue; }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]/.test(line); const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, ''));
      const L = items.map((t, n) => <li key={n}>{inline(t)}</li>); blocks.push(ordered ? <ol key={key++}>{L}</ol> : <ul key={key++}>{L}</ul>); continue;
    }
    if (line.includes('|')) {
      const buf: string[] = []; let j = i; while (j < lines.length && lines[j].includes('|')) buf.push(lines[j++]);
      const t = parseTable(buf.join('\n'));
      if (t) {
        blocks.push(<div key={key++} className="wp-table-view"><table className="wp-table"><thead><tr>{t.head.map((c, n) => <th key={n} style={{ textAlign: t.align[n] ?? undefined }}>{inline(c)}</th>)}</tr></thead>
          <tbody>{t.rows.map((r, n) => <tr key={n}>{r.map((c, m) => <td key={m} style={{ textAlign: t.align[m] ?? undefined }}>{inline(c)}</td>)}</tr>)}</tbody></table></div>);
        i = j; continue;
      }
    }
    const buf: string[] = []; while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\s*([-*+]|\d+[.)])\s)/.test(lines[i])) buf.push(lines[i++]);
    blocks.push(<p key={key++}>{buf.map((t, n) => <Fragment key={n}>{n > 0 && ' '}{inline(t)}</Fragment>)}</p>);
  }
  return <div className={`wp-prose wp-readme ${className ?? ''}`}>{blocks}</div>;
}
