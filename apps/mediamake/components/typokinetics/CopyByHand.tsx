'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

/*
 * Copying with a way out: the clipboard first; when the browser refuses, the same text in a dialog,
 * selected, to copy by hand. The cart's prompt and a look's own prompt copy this way.
 */

/** Copies the text; false when the browser refuses or has no clipboard, so the page shows it to copy by hand. */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

/** What the dialog shows: its title, and what the text is (for the field's label). */
export type ByHand = { title: string; label: string; text: string };

/** Copies, and says which button copied for 2 seconds; a refusal opens the dialog with the text. */
export function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const [byHand, setByHand] = useState<ByHand | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(async (key: string, what: ByHand) => {
    if (await copyText(what.text)) {
      setCopied(key);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), 2000);
    } else setByHand(what);
  }, []);
  return { copied, copy, byHand, closeByHand: () => setByHand(null) };
}

/** When the browser won't copy: the same text, selected, to copy by hand. */
export function CopyByHand({ what, onClose }: { what: ByHand | null; onClose: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const selectAll = () => {
    field.current?.focus();
    field.current?.select();
  };
  const short = (what?.text.length ?? 0) < 400;
  return (
    <Dialog open={what !== null} onOpenChange={open => !open && onClose()}>
      <DialogContent
        className="sm:max-w-lg"
        onOpenAutoFocus={e => {
          e.preventDefault();
          selectAll();
        }}
      >
        <DialogHeader>
          <DialogTitle>{what?.title}</DialogTitle>
          <DialogDescription>The browser didn&apos;t let the page copy it. Copy it from here (Ctrl+C, or ⌘C on a Mac).</DialogDescription>
        </DialogHeader>
        <Textarea ref={field} readOnly value={what?.text ?? ''} aria-label={what?.label} className={`${short ? 'h-24 break-all' : 'h-64'} resize-none font-mono text-xs`} />
        <DialogFooter>
          <Button variant="outline" onClick={selectAll}>
            Select all
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
