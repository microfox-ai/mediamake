'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckIcon, CopyIcon, ShoppingBagIcon, XIcon } from 'lucide-react';
import { Hint } from '@/components/revisions/keyboard';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { cartPrompt, MOST_NOTE, type CartItem } from '@/lib/typokinetics/cart';
import { KINDS } from '@/lib/typokinetics/catalog';
import { changedOf, settingLines } from '@/lib/typokinetics/settings';
import { cn } from '@/lib/utils';
import { CopyByHand, useCopy } from './CopyByHand';
import { lookNow, useLook, useSelector } from './selector-store';

/*
 * The cart: the looks picked so far, by kind, each with a note on how it is meant to be used, a note
 * on all of it, and Copy prompt, which gives the whole thing as one prompt for an AI.
 */

/** The cart's prompt, as the page has the looks and their settings now. The font the looks were tried in is not in it. */
export const promptNow = (): string => {
  const { cart, settings } = useSelector.getState();
  return cartPrompt(cart, lookNow, look => settingLines(look, settings[look.key]));
};

function Item({ item, fresh }: { item: CartItem; fresh: boolean }) {
  const note = useSelector(s => s.note);
  const remove = useSelector(s => s.remove);
  const openLook = useSelector(s => s.openLook);
  const look = useLook(item.key);
  const values = useSelector(s => s.settings[item.key]);
  const changed = useMemo(() => (look ? changedOf(look, values).length : 0), [look, values]);
  const row = useRef<HTMLLIElement>(null);
  // a look just added shows itself: the panel scrolls to it
  useEffect(() => {
    if (fresh) row.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [fresh]);
  return (
    <li ref={row} data-cart-item={item.key} className="flex flex-col gap-1.5 rounded-lg border bg-card p-2.5">
      <div className="flex min-w-0 items-center gap-1">
        <button
          type="button"
          onClick={() => openLook(item.key)}
          className="min-w-0 flex-1 cursor-pointer truncate rounded-sm text-left text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {item.name}
        </button>
        <Hint label={`Take ${item.name} out of the cart`}>
          <Button variant="ghost" size="sm" className="size-7 shrink-0 p-0 text-muted-foreground" onClick={() => remove(item.key)}>
            <XIcon className="size-3.5" />
          </Button>
        </Hint>
      </div>
      <Textarea
        value={item.note}
        onChange={e => note(item.key, e.target.value)}
        maxLength={MOST_NOTE}
        rows={2}
        placeholder="How will you use it? For the chorus only, for the hero words…"
        aria-label={`Your note on ${item.name}`}
        className="min-h-14 resize-none text-sm md:text-[13px]"
      />
      {changed > 0 && (
        <p className="text-[11px] text-muted-foreground">
          {changed} {changed === 1 ? 'setting' : 'settings'} changed: in the prompt
        </p>
      )}
    </li>
  );
}

/** The whole prompt, to read before copying. */
function PromptDialog({ open, onClose, onCopy, copied }: { open: boolean; onClose: () => void; onCopy: () => void; copied: boolean }) {
  // read when it opens: the dialog shows what Copy prompt would copy right now
  const text = useMemo(() => (open ? promptNow() : ''), [open]);
  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>The prompt</DialogTitle>
          <DialogDescription>What Copy prompt copies: every look in the cart with your notes, ready to paste to an AI.</DialogDescription>
        </DialogHeader>
        <pre tabIndex={0} className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {text}
        </pre>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={onCopy}>
            {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
            {copied ? 'Copied' : 'Copy prompt'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** `sheet`: the panel is in a sheet, whose close button sits in its top right corner. */
export function CartPanel({ sheet = false }: { sheet?: boolean }) {
  const cart = useSelector(s => s.cart);
  const cartNote = useSelector(s => s.cartNote);
  const emptyCart = useSelector(s => s.emptyCart);
  const { copied, copy, byHand, closeByHand } = useCopy();
  const [reading, setReading] = useState(false);
  const [emptying, setEmptying] = useState(false);
  // the look added since the panel last drew, so it can scroll to it (none on the first draw)
  const seen = useRef<Set<string> | null>(null);
  const fresh = seen.current ? cart.items.find(item => !seen.current!.has(item.key))?.key : undefined;
  useEffect(() => {
    seen.current = new Set(cart.items.map(item => item.key));
  }, [cart.items]);

  const copyPrompt = () => void copy('prompt', { title: 'Copy the prompt', label: 'The prompt', text: promptNow() });
  const count = cart.items.length;

  return (
    <section aria-label="Cart" className="flex h-full min-h-0 flex-col">
      <header className={cn('flex shrink-0 items-center gap-2 px-4 pb-2 pt-4', sheet && 'pr-12')}>
        <ShoppingBagIcon className="size-4 text-muted-foreground" aria-hidden />
        <h2 className="text-sm font-semibold">Cart</h2>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {count === 0 ? 'empty' : `${count} ${count === 1 ? 'look' : 'looks'}`}
        </span>
        {count > 0 && (
          <button
            type="button"
            onClick={() => setEmptying(true)}
            className="ml-auto cursor-pointer rounded-sm text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Empty
          </button>
        )}
      </header>

      {count === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-10 text-center">
          <p className="text-sm font-medium">Nothing picked yet</p>
          <p className="text-xs text-muted-foreground">
            Click <span className="font-medium text-foreground">+ Add</span> on a word effect, a layout or a font mix you like. Write beside each how you would use it, then copy it all as one prompt.
          </p>
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
            {KINDS.map(({ kind, label }) => {
              const items = cart.items.filter(item => item.kind === kind);
              if (!items.length) return null;
              return (
                <div key={kind} className="mt-2 first:mt-0">
                  <h3 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {label} · {items.length}
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {items.map(item => (
                      <Item key={item.key} item={item} fresh={item.key === fresh} />
                    ))}
                  </ul>
                </div>
              );
            })}
            <label className="mt-4 flex flex-col gap-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Note on all of it</span>
              <Textarea
                value={cart.note}
                onChange={e => cartNote(e.target.value)}
                maxLength={MOST_NOTE}
                rows={2}
                placeholder="The song, the mood, what to avoid…"
                className="min-h-14 resize-none text-sm md:text-[13px]"
              />
            </label>
          </div>
          <footer className="flex shrink-0 gap-2 border-t p-3">
            <Button className="flex-1" onClick={copyPrompt}>
              {copied === 'prompt' ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
              {copied === 'prompt' ? 'Copied' : 'Copy prompt'}
            </Button>
            <Button variant="outline" onClick={() => setReading(true)}>
              Read it
            </Button>
          </footer>
        </>
      )}

      <PromptDialog open={reading} onClose={() => setReading(false)} onCopy={copyPrompt} copied={copied === 'prompt'} />
      <CopyByHand what={byHand} onClose={closeByHand} />
      <AlertDialog open={emptying} onOpenChange={setEmptying}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Empty the cart?</AlertDialogTitle>
            <AlertDialogDescription>
              {count === 1 ? 'The look' : `All ${count} looks`} and your notes are taken out. Your stars stay.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={emptyCart}>Empty the cart</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
