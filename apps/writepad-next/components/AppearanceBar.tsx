'use client';
import { ChevronDown, PaintBucket, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fontOf } from '@/lib/client/editor-prefs';
import { useEditorPrefs } from '@/lib/client/use-editor-prefs';
import { FontList, LayoutPanel, PageColorGrid, SizeControl, TextColorGrid } from './AppearancePanels';
import { cx } from './ui';

/** A popover that opens under its button. Fixed-position, so the formatting bar's own scrolling can never clip it. */
function Pop({ trigger, width, label, testid, children }: { trigger: (open: boolean, toggle: () => void) => ReactNode; width: number; label: string; testid: string; children: ReactNode }) {
  const [open, setOpen] = useState(false); const [pos, setPos] = useState({ left: 8, top: 0 });
  const wrap = useRef<HTMLDivElement>(null);
  const toggle = () => {
    if (!open && wrap.current) { const r = wrap.current.getBoundingClientRect(); setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: r.bottom + 6 }); }
    setOpen((o) => !o);
  };
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div ref={wrap} className="shrink-0">
      {trigger(open, toggle)}
      {open && <div role="dialog" aria-label={label} data-testid={testid} style={{ position: 'fixed', left: pos.left, top: pos.top, width, maxWidth: 'calc(100vw - 16px)' }} className="z-50 max-h-[min(34rem,calc(100vh-7rem))] overflow-y-auto rounded-xl border border-line bg-panel p-3 shadow-xl">{children}</div>}
    </div>
  );
}

const iconBtn = (open: boolean) => cx('grid h-7 w-7 place-items-center rounded-md transition-colors hover:bg-hover hover:text-ink', open ? 'bg-hover text-ink' : 'text-mute');

/** Font, size, text colour, page colour and page layout: at the start of the formatting bar, as in a word processor. */
export function AppearanceBar() {
  const { prefs, update, reset } = useEditorPrefs();
  const font = fontOf(prefs.font);
  const inkShown = prefs.ink === 'auto' ? 'var(--text)' : prefs.ink; const pageShown = prefs.page === 'theme' ? 'var(--bg)' : prefs.page;
  return (
    <div className="flex shrink-0 items-center gap-1.5" data-testid="appearance-bar">
      <Pop width={290} label="Font" testid="font-popover" trigger={(open, toggle) => (
        <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`Font: ${font.label}`} data-testid="font-button" data-tip="Font (Preview and Markdown)" onClick={toggle}
          className={cx('flex h-7 w-36 items-center gap-1 rounded-md border border-line bg-panel px-2 text-left text-[13px] transition-colors hover:border-line2', open && 'border-accent')}>
          <span className="min-w-0 flex-1 truncate" style={{ fontFamily: font.css }}>{prefs.font === 'default' ? 'Default' : font.label}</span><ChevronDown size={13} className="shrink-0 text-mute" />
        </button>)}>
        <FontList prefs={prefs} update={update} className="-m-1 max-h-[26rem]" />
      </Pop>
      <SizeControl prefs={prefs} update={update} />
      <Pop width={236} label="Text colour" testid="text-color-popover" trigger={(open, toggle) => (
        <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-label="Text colour" data-testid="text-color-button" data-tip="Text colour" onClick={toggle} className={cx(iconBtn(open), 'flex-col gap-0 pt-0.5')}>
          <span className="text-[15px] font-bold leading-none">A</span><span className="mt-0.5 h-[3px] w-4 rounded-sm border border-black/10 dark:border-white/20" style={{ background: inkShown }} />
        </button>)}>
        <div className="mb-2 text-xs font-semibold">Text colour</div><TextColorGrid prefs={prefs} update={update} />
      </Pop>
      <Pop width={236} label="Page colour" testid="page-color-popover" trigger={(open, toggle) => (
        <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-label="Page colour" data-testid="page-color-button" data-tip="Page colour" onClick={toggle} className={cx(iconBtn(open), 'flex-col gap-0 pt-0.5')}>
          <PaintBucket size={14} /><span className="mt-0.5 h-[3px] w-4 rounded-sm border border-black/10 dark:border-white/20" style={{ background: pageShown }} />
        </button>)}>
        <div className="mb-2 text-xs font-semibold">Page colour</div><PageColorGrid prefs={prefs} update={update} />
      </Pop>
      <Pop width={260} label="Spacing and width" testid="layout-popover" trigger={(open, toggle) => (
        <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-label="Spacing and page width" data-testid="layout-button" data-tip="Spacing, width, reset" onClick={toggle} className={iconBtn(open)}><SlidersHorizontal size={14} /></button>)}>
        <LayoutPanel prefs={prefs} update={update} reset={reset} />
      </Pop>
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
    </div>
  );
}
