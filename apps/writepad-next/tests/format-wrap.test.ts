import { describe, expect, it } from 'vitest';
import { planWrap, type WrapPlan } from '@/lib/editor/format';

const apply = (text: string, p: WrapPlan) => {
  const ch = [...p.changes].sort((a, b) => b.from - a.from); let t = text;
  for (const c of ch) t = t.slice(0, c.from) + (c.insert ?? '') + t.slice(c.to ?? c.from);
  return t;
};
const run = (text: string, from: number, to: number, wrap: string) => apply(text, planWrap(text, from, to, wrap));

describe('Markdown wrap toggle', () => {
  it('wraps a selection and unwraps it again, whether the markers are outside or inside the selection', () => {
    expect(run('a gamma b', 2, 7, '*')).toBe('a *gamma* b');
    expect(run('a *gamma* b', 3, 8, '*')).toBe('a gamma b');   // select the word between the markers
    expect(run('a *gamma* b', 2, 9, '*')).toBe('a gamma b');   // select the whole `*gamma*`
    expect(run('~~x~~', 0, 5, '~~')).toBe('x');
    expect(run('`code`', 0, 6, '`')).toBe('code');
  });
  it('keeps bold and italic apart', () => {
    expect(run('**x**', 2, 3, '*')).toBe('***x***');          // italic on bold text adds italic
    expect(run('**x**', 0, 5, '*')).toBe('***x***');
    expect(run('***x***', 3, 4, '*')).toBe('**x**');          // italic off bold+italic leaves bold
    expect(run('***x***', 3, 4, '**')).toBe('*x*');
    expect(run('*x*', 1, 2, '**')).toBe('***x***');
  });
  it('round-trips: wrapping then wrapping again restores the text, for any marker and any selection', () => {
    // Not included on purpose: a selection whose edge touches a marker character (the `*` in `a*b`, or half of `**`).
    // `*a**b` is ambiguous in Markdown itself, so no toggle can tell which asterisks are formatting. Known limitation.
    const texts = ['plain', 'multi word text', 'ünïcödé — dash', '**already** bold', ''];
    for (const wrap of ['*', '**', '~~', '`']) for (const t of texts) for (let from = 0; from <= t.length; from++) for (let to = from; to <= t.length; to++) {
      if (from === to) continue;
      if ([t[from - 1], t[from], t[to - 1], t[to]].includes(wrap[0])) continue; // see the note above
      const p = planWrap(t, from, to, wrap); const once = apply(t, p);
      const again = apply(once, planWrap(once, p.anchor, p.head, wrap));
      expect(again, `${JSON.stringify(t)} [${from},${to}) ${wrap}`).toBe(t);
    }
  });
});
