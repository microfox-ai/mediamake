'use client';
import type { EditorPrefs } from '@/lib/client/editor-prefs';
import { FontList, LayoutPanel, PageColorGrid, SizeControl, TextColorGrid } from './AppearancePanels';

/** The Settings page's copy of every writing-area control (the same ones live in the formatting bar above the page). */
export function TypographyControls({ prefs, update, reset }: { prefs: EditorPrefs; update: (p: Partial<EditorPrefs>) => void; reset: () => void }) {
  return (
    <div className="grid gap-6 md:grid-cols-2" data-testid="typography-controls">
      <div data-testid="font-setting"><div className="mb-1.5 text-xs font-semibold">Font</div><div className="rounded-md border border-line bg-panel"><FontList prefs={prefs} update={update} className="max-h-[34rem]" /></div></div>
      <div className="space-y-5">
        <div><div className="mb-1.5 text-xs font-semibold">Text size</div><SizeControl prefs={prefs} update={update} /></div>
        <div><div className="mb-1.5 text-xs font-semibold">Text colour</div><TextColorGrid prefs={prefs} update={update} /></div>
        <div><div className="mb-1.5 text-xs font-semibold">Page colour</div><PageColorGrid prefs={prefs} update={update} /></div>
        <LayoutPanel prefs={prefs} update={update} reset={reset} />
      </div>
    </div>
  );
}
