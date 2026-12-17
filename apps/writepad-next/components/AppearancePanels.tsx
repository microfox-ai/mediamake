'use client';
import { Check, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FONTS, FONT_GROUPS, PAGE_NAMES, PAGE_SWATCHES, PALETTE, SIZE, SIZE_PRESETS, SPACINGS, TEXT_GREYS, THEME_BG, WIDTHS, contrast, toneOfPage, type EditorPrefs } from '@/lib/client/editor-prefs';
import { cx } from './ui';

type Update = (p: Partial<EditorPrefs>) => void;
const seg = (on: boolean) => cx('rounded-md border px-2.5 py-1 text-xs font-medium transition-colors', on ? 'border-accent bg-soft text-ink ring-1 ring-accent/30' : 'border-line bg-panel text-mute hover:border-line2 hover:text-ink');

/** Every font, each drawn in itself (as Word does), grouped. One choice changes Preview and Markdown together. */
export function FontList({ prefs, update, className }: { prefs: EditorPrefs; update: Update; className?: string }) {
  const sel = useRef<HTMLButtonElement>(null);
  useEffect(() => { sel.current?.scrollIntoView({ block: 'center' }); }, []);
  return (
    <div role="radiogroup" aria-label="Font" className={cx('overflow-y-auto', className)} data-testid="font-list">
      {FONT_GROUPS.map((g) => (
        <div key={g}>
          <div className="sticky top-0 z-[1] bg-panel px-2.5 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">{g}</div>
          {FONTS.filter((f) => f.group === g).map((f) => {
            const on = prefs.font === f.id;
            return (
              <button key={f.id} ref={on ? sel : undefined} type="button" role="radio" aria-checked={on} data-font-choice={f.id} onClick={() => update({ font: f.id })}
                className={cx('flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[15px] transition-colors hover:bg-hover', on && 'bg-soft')} style={{ fontFamily: f.css }}>
                <span className="min-w-0 flex-1 truncate">{f.id === 'default' ? 'Default (serif in Preview, code in Markdown)' : f.label}</span>
                {on && <Check size={14} className="shrink-0 text-accent" />}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Text size with − / + and a box you can type in or pick a preset from. */
export function SizeControl({ prefs, update, className }: { prefs: EditorPrefs; update: Update; className?: string }) {
  const [draft, setDraft] = useState(String(prefs.size));
  useEffect(() => setDraft(String(prefs.size)), [prefs.size]);
  const set = (n: number) => update({ size: Math.min(SIZE.max, Math.max(SIZE.min, Math.round(n))) });
  const commit = () => { const n = Number(draft); if (Number.isFinite(n) && draft.trim() !== '') set(n); else setDraft(String(prefs.size)); };
  return (
    <div className={cx('inline-flex items-center', className)} data-testid="size-control">
      <button type="button" aria-label="Smaller text" onMouseDown={(e) => e.preventDefault()} onClick={() => set(prefs.size - 1)} disabled={prefs.size <= SIZE.min} className="grid h-7 w-6 place-items-center rounded-l-md border border-r-0 border-line bg-panel text-mute hover:text-ink disabled:opacity-40"><Minus size={12} /></button>
      <input aria-label="Text size" list="wp-sizes" inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 2))} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur(); } }}
        className="h-7 w-10 border border-line bg-panel text-center text-xs font-medium text-ink outline-none focus:border-accent" />
      <datalist id="wp-sizes">{SIZE_PRESETS.map((n) => <option key={n} value={n} />)}</datalist>
      <button type="button" aria-label="Larger text" onMouseDown={(e) => e.preventDefault()} onClick={() => set(prefs.size + 1)} disabled={prefs.size >= SIZE.max} className="grid h-7 w-6 place-items-center rounded-r-md border border-l-0 border-line bg-panel text-mute hover:text-ink disabled:opacity-40"><Plus size={12} /></button>
    </div>
  );
}

const Swatch = ({ color, on, name, onPick }: { color: string; on: boolean; name?: string; onPick: () => void }) => (
  <button type="button" role="radio" aria-checked={on} aria-label={name ?? color} data-tip={name ?? color} data-swatch={color} onClick={onPick}
    className={cx('grid h-[22px] w-[22px] place-items-center rounded-[5px] border transition-transform hover:z-[1] hover:scale-110', on ? 'border-accent ring-2 ring-accent/50' : 'border-black/15 dark:border-white/20')} style={{ background: color }}>
    {on && <Check size={12} style={{ color: toneOfPage(color) === 'dark' ? '#fff' : '#000' }} />}
  </button>
);

/** The page behind the text as the writer will see it now: their colour, else the theme's. */
const pageNow = (prefs: EditorPrefs) => prefs.page !== 'theme' ? prefs.page : THEME_BG[(typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') ? 'dark' : 'light'];

/** Word-style colour grid for the text. "Automatic" follows the theme (and the page colour). Warns when the text would be hard to read. */
export function TextColorGrid({ prefs, update }: { prefs: EditorPrefs; update: Update }) {
  const ratio = prefs.ink === 'auto' ? null : contrast(prefs.ink, pageNow(prefs));
  return (
    <div className="space-y-2" data-testid="text-colors">
      <button type="button" role="radio" aria-checked={prefs.ink === 'auto'} onClick={() => update({ ink: 'auto' })} className={cx('flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium', prefs.ink === 'auto' ? 'border-accent bg-soft' : 'border-line hover:bg-hover')}><span className="grid h-5 w-5 place-items-center rounded border border-line bg-bg text-[11px] font-bold">A</span>Automatic<span className="ml-auto font-normal text-mute">follows the theme</span></button>
      <div role="radiogroup" aria-label="Text colour" className="space-y-[3px]">
        <div className="flex gap-[3px]">{TEXT_GREYS.map((c) => <Swatch key={c} color={c} on={prefs.ink === c} onPick={() => update({ ink: c })} />)}</div>
        {PALETTE.map((row, i) => <div key={i} className="flex gap-[3px]">{row.map((c) => <Swatch key={c} color={c} on={prefs.ink === c} onPick={() => update({ ink: c })} />)}</div>)}
      </div>
      <CustomColor value={prefs.ink === 'auto' ? '#2a2620' : prefs.ink} onPick={(c) => update({ ink: c })} label="Custom text colour" />
      {ratio !== null && ratio < 3 && <p role="alert" className="rounded-md bg-warn/15 px-2 py-1 text-[11px] leading-snug text-ink">This colour is hard to read on your page ({ratio.toFixed(1)}:1). Pick one with more contrast.</p>}
    </div>
  );
}

export function PageColorGrid({ prefs, update }: { prefs: EditorPrefs; update: Update }) {
  const ratio = prefs.ink === 'auto' || prefs.page === 'theme' ? null : contrast(prefs.ink, prefs.page);
  return (
    <div className="space-y-2" data-testid="page-colors">
      <button type="button" role="radio" aria-checked={prefs.page === 'theme'} onClick={() => update({ page: 'theme' })} className={cx('flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium', prefs.page === 'theme' ? 'border-accent bg-soft' : 'border-line hover:bg-hover')}><span className="h-5 w-5 rounded border border-line" style={{ background: 'linear-gradient(135deg, #fdfcf9 50%, #272524 50%)' }} />Match theme<span className="ml-auto font-normal text-mute">Light or Dark</span></button>
      <div role="radiogroup" aria-label="Page colour" className="grid grid-cols-6 gap-1.5">{PAGE_SWATCHES.map((c) => <Swatch key={c} color={c} name={PAGE_NAMES[c]} on={prefs.page === c} onPick={() => update({ page: c })} />)}</div>
      <CustomColor value={prefs.page === 'theme' ? '#fbf7ee' : prefs.page} onPick={(c) => update({ page: c })} label="Custom page colour" />
      {ratio !== null && ratio < 3 && <p role="alert" className="rounded-md bg-warn/15 px-2 py-1 text-[11px] leading-snug text-ink">Your text colour is hard to read on this page ({ratio.toFixed(1)}:1). Set the text colour to Automatic or pick a different page.</p>}
    </div>
  );
}

function CustomColor({ value, onPick, label }: { value: string; onPick: (c: string) => void; label: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const apply = (v: string) => { const t = v.startsWith('#') ? v : `#${v}`; if (/^#[0-9a-fA-F]{6}$/.test(t)) onPick(t.toLowerCase()); };
  return (
    <label className="flex items-center gap-2 text-xs text-mute">
      <input type="color" aria-label={label} value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'} onChange={(e) => onPick(e.target.value)} className="h-7 w-9 cursor-pointer rounded border border-line bg-panel p-0.5" />
      <span>Custom</span>
      <input aria-label={`${label} (hex)`} value={draft} maxLength={7} onChange={(e) => { setDraft(e.target.value); apply(e.target.value); }} className="h-7 w-[5.5rem] rounded-md border border-line bg-panel px-2 font-mono text-xs uppercase text-ink outline-none focus:border-accent" />
    </label>
  );
}

/** Spacing, width and reset: the things that are about the page rather than the letters. */
export function LayoutPanel({ prefs, update, reset }: { prefs: EditorPrefs; update: Update; reset: () => void }) {
  return (
    <div className="space-y-3">
      <div><div className="mb-1.5 text-xs font-semibold">Line spacing</div><div role="radiogroup" aria-label="Line spacing" className="flex flex-wrap gap-1.5">{SPACINGS.map((s) => <button key={s.id} type="button" role="radio" aria-checked={prefs.spacing === s.id} onClick={() => update({ spacing: s.id })} className={seg(prefs.spacing === s.id)}>{s.label}</button>)}</div></div>
      <div><div className="mb-1.5 flex justify-between text-xs"><span className="font-semibold">Page width</span><span className="text-faint">Preview</span></div><div role="radiogroup" aria-label="Page width" className="flex flex-wrap gap-1.5">{WIDTHS.map((w) => <button key={w.id} type="button" role="radio" aria-checked={prefs.width === w.id} onClick={() => update({ width: w.id })} className={seg(prefs.width === w.id)}>{w.label}</button>)}</div></div>
      <p className="text-[11px] leading-snug text-faint">Fonts, sizes and colours change how your page looks to you. They are not written into the document, so your Markdown stays plain.</p>
      <button type="button" onClick={reset} className="text-xs text-mute underline-offset-2 hover:text-ink hover:underline">Reset to defaults</button>
    </div>
  );
}
