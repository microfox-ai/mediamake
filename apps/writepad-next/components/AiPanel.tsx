'use client';
import { Sparkles } from 'lucide-react';
import Link from 'next/link';
import type { AiEditing } from '@/lib/client/use-ai-editing';
import { Button } from './ui';

export function AiPanel({ ai, mode }: { ai: AiEditing; mode: 'preview' | 'markdown' }) {
  if (ai.connected === null) return <p className="p-3 text-xs text-mute">Checking AI settings...</p>;
  if (!ai.connected) {
    return (
      <div className="space-y-3 p-4 text-sm" data-testid="ai-connect">
        <Sparkles className="text-accent" size={22} />
        <h3 className="font-semibold">Connect an AI provider</h3>
        <p className="text-xs text-mute">Autocomplete and word alternatives use your own API key (Anthropic, OpenAI or Google). It is stored encrypted and never shown again.</p>
        <Link href="/settings"><Button variant="primary">Open AI settings</Button></Link>
      </div>
    );
  }
  const sel = ai.selection;
  return (
    <div className="space-y-5 p-3 text-sm" data-testid="ai-panel">
      <section>
        <label className="flex items-center justify-between"><span className="font-semibold">Autocomplete</span><input type="checkbox" aria-label="Autocomplete" checked={ai.autocomplete} onChange={(e) => ai.setAutocomplete(e.target.checked)} /></label>
        <p className="mt-1 text-xs text-mute">Grey text appears after you pause at the end of a line. <kbd className="rounded border border-line px-1">Tab</kbd> accepts, <kbd className="rounded border border-line px-1">Esc</kbd> dismisses. Nothing is inserted on its own.</p>
        {ai.autoError && <p role="alert" className="mt-1 text-xs text-bad">{ai.autoError}</p>}
      </section>
      <section>
        <h3 className="font-semibold">Word and phrase alternatives</h3>
        {!sel ? <p className="mt-1 text-xs text-mute">Select a word or phrase in the {mode === 'preview' ? 'Preview' : 'Markdown'} editor.</p> : (
          <div className="mt-2 space-y-2">
            <p className="rounded-md border border-line bg-bg px-2 py-1.5 text-xs">Selected: <span className="text-ink" data-testid="selected-text">{sel.text}</span></p>
            <Button onClick={ai.requestAlternatives} disabled={ai.alt.status === 'loading'}><Sparkles size={13} /> {ai.alt.status === 'loading' ? 'Writing...' : 'Suggest alternatives'}</Button>
          </div>
        )}
        {ai.alt.status === 'loading' && ai.alt.items.length > 0 && (
          <ul className="mt-2 space-y-1" data-testid="alternatives-partial" aria-label="Suggestions arriving">
            {ai.alt.items.map((a) => <li key={a} className="rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-[13px] text-mute">{a}</li>)}
          </ul>
        )}
        {ai.alt.status === 'error' && <p role="alert" className="mt-2 text-xs text-bad">{ai.alt.message}</p>}
        {ai.alt.status === 'done' && (
          <ul className="mt-2 space-y-1" data-testid="alternatives">
            {ai.alt.items.length === 0 && <li className="text-xs text-mute">No alternatives came back. Try again or select a longer phrase.</li>}
            {ai.alt.items.map((a) => <li key={a}><button className="w-full rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-left text-[13px] hover:border-accent" onClick={() => ai.applyAlternative(a)}>{a}</button></li>)}
            {ai.alt.items.length > 0 && <li className="pt-1 text-[11px] text-mute">Click one to replace the selection. Only the selected text changes.</li>}
          </ul>
        )}
      </section>
      <section data-testid="ai-context" aria-label="Context sent to the AI">
        <h3 className="font-semibold">Context sent to the AI</h3>
        {!ai.context ? <p className="mt-1 text-xs text-mute">Nothing yet. After a suggestion, the project documents used as background are listed here.</p> : (
          <>
            <p className="mt-1 text-xs text-mute">For the last {ai.context.for === 'autocomplete' ? 'autocomplete' : 'alternatives'} request. Only these documents, trimmed to a size budget, were included.</p>
            {ai.context.items.length === 0 ? <p className="mt-2 text-xs text-mute">No other documents: the AI saw only the text around your cursor. Mark folders with a context role in Project settings to give it background.</p> : (
              <ul className="mt-2 space-y-1">
                {ai.context.items.map((c) => (
                  <li key={c.path + c.reason} className="flex items-center justify-between gap-2 rounded-md border border-line bg-bg px-2 py-1 text-xs"><span className="truncate" title={c.path}>{c.path}</span><span className="shrink-0 text-mute">{c.roleLabel} · {c.reason === 'always' ? 'always' : 'relevant'}</span></li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}
