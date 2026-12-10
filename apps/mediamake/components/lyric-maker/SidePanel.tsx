'use client';

import { cn } from '@/lib/utils';
import { OptionControls } from './OptionControls';
import { ExampleReferences } from './ReferencesPanel';
import { TranscriptPicker } from './TranscriptPicker';

/*
 * The right pane: the song whose words play (the Transcript), then the chosen style's options and the
 * example references it was made from.
 */

/** A pane's part: its heading and one plain line, then what it holds. */
export function Section({ title, line, children, className }: { title: string; line?: string; children?: React.ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('flex flex-col gap-1', className)}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {line && <p className="text-xs text-muted-foreground">{line}</p>}
      {children}
    </section>
  );
}

export function SidePanel() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="flex flex-col gap-6 p-4">
        <Section title="Transcript" className="gap-3">
          <TranscriptPicker />
        </Section>
        <Section title="Options" className="gap-3">
          <OptionControls />
        </Section>
        <Section title="Example references" className="gap-3">
          <ExampleReferences />
        </Section>
      </div>
    </div>
  );
}
