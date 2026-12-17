/**
 * Debounced, abortable suggestion requests shared by both editors.
 * - waits `delay` ms of quiet before asking (typing keeps resetting the timer)
 * - aborts the previous request whenever a newer one starts or the writer moves on
 * - never throws to the editor; a failed request simply yields no suggestion
 */
export class Autocompleter {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ctl: AbortController | null = null;
  private seq = 0;
  constructor(private fetcher: (before: string, after: string, signal: AbortSignal, partial: (text: string) => void) => Promise<string>, private delay = 700) {}

  schedule(before: string, after: string, deliver: (text: string) => void) {
    this.cancel();
    const my = ++this.seq;
    this.timer = setTimeout(async () => {
      const ctl = (this.ctl = new AbortController());
      try {
        const live = () => my === this.seq && !ctl.signal.aborted;
        // Streamed pieces show up as they are written; a stale or aborted request never shows anything.
        const text = await this.fetcher(before, after, ctl.signal, (t) => { if (live() && t) deliver(t); });
        if (live() && text) deliver(text); // the cleaned final text replaces the pieces
      } catch { /* aborted or failed: no suggestion */ }
    }, this.delay);
  }

  cancel() {
    this.seq++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null; this.ctl?.abort(); this.ctl = null;
  }
}

/** Whether a suggestion should be requested here at all. */
export function shouldSuggest(o: { selectionEmpty: boolean; composing: boolean; before: string; atLineEnd: boolean; inCode: boolean }) {
  return o.selectionEmpty && !o.composing && o.atLineEnd && !o.inCode && o.before.trim().length >= 12;
}
