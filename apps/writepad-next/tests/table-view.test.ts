// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildTable, parseTable } from '@/lib/editor/table-view';

describe('Markdown table reading (display only)', () => {
  it('reads header, alignment and rows', () => {
    const t = parseTable('| Tide | Hour | Note |\n|:---|---:|:---:|\n| High | 6:40 | a |\n| Low | 12:55 |')!;
    expect(t.head).toEqual(['Tide', 'Hour', 'Note']);
    expect(t.align).toEqual(['left', 'right', 'center']);
    expect(t.rows).toEqual([['High', '6:40', 'a'], ['Low', '12:55', '']]); // a short row is padded, never dropped
  });
  it('accepts tables without outer pipes, CRLF, escaped pipes and pipes inside code', () => {
    expect(parseTable('a | b\r\n--- | ---\r\n1 | 2')!.rows).toEqual([['1', '2']]);
    expect(parseTable('| a | b |\n|---|---|\n| x \\| y | `p|q` |')!.rows).toEqual([['x | y', '`p|q`']]);
  });
  it('does not mistake other blocks for tables', () => {
    for (const s of ['just text', '| only a header |', 'a | b\nnot a delimiter row', '<div>html</div>', '- a | b\n- c', 'a | b\n|---|', '']) expect(parseTable(s)).toBeNull();
  });
  it('draws cell text as text, never as markup', () => {
    const t = parseTable('| h |\n|---|\n| <img src=x onerror=alert(1)> **bold** `code` *it* |')!;
    const el = buildTable(t);
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('strong')?.textContent).toBe('bold');
    expect(el.querySelector('code')?.textContent).toBe('code');
    expect(el.querySelector('em')?.textContent).toBe('it');
    expect(el.querySelector('td')?.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(el.querySelectorAll('thead th')).toHaveLength(1);
  });
});
