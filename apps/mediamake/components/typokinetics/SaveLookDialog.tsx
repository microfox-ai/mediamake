'use client';

import { useEffect, useId, useState } from 'react';
import { Loader2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { saveSentence } from '@/lib/typokinetics/looks';
import { heldSentence } from './looks-store';
import { useLooks, looks, tunedOn } from './use-looks';

/*
 * "Save as a look": its name, what it suits, notes, what it was tuned on (the project or file on the page,
 * shown so it can be changed or cleared: it goes to the space as shown), and the space it goes in (the
 * personal one first, then each project the person can add to). The sentence the Library asks is shown as it will be done,
 * and the Save button is the person's yes. A name the space has already asks: a new look under another
 * name (the default), or "Replace <name>", with its own sentence and its own button.
 */

type Clash = {
  name: string;
  suggestion: string;
  choice: 'new' | 'replace';
  trashed?: boolean;
};

export function SaveLookDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; onSaved: (message: string) => void }) {
  const spaces = useLooks(s => s.spaces);
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [suits, setSuits] = useState('');
  const [notes, setNotes] = useState('');
  const [madeOn, setMadeOn] = useState('');
  const [clash, setClash] = useState<Clash | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const ids = { name: useId(), suits: useId(), notes: useId(), madeOn: useId(), madeOnHint: useId(), space: useId() };

  // the spaces are asked for when the dialog opens (one call, once a page load)
  useEffect(() => {
    if (!open) return;
    setSaid(null);
    setLoadFailed(null);
    setMadeOn(tunedOn());
    looks
      .getState()
      .loadSpaces()
      .catch(e => setLoadFailed(e instanceof Error ? e.message : String(e)));
  }, [open]);
  const space = spaces?.find(s => s.id === spaceId) ?? spaces?.[0] ?? null;

  const replacing = clash?.choice === 'replace' ? clash.name : null;
  const shownName = replacing ?? name.trim();
  const held = space && !space.hasLooks && space.heldBy !== undefined ? heldSentence(space.name, space.heldBy) : null;
  const sentence =
    space && shownName && !held
      ? saveSentence({
          name: shownName,
          space: space.name,
          made: !space.hasLooks,
          replace: !!replacing,
        })
      : null;

  const save = async () => {
    if (!space) return;
    setBusy(true);
    setSaid(null);
    try {
      const out = await looks.getState().save({
        space: space.id,
        name: replacing ?? name,
        suits,
        notes,
        madeOn,
        replace: !!replacing,
      });
      if (out.kind === 'exists') {
        setClash({
          name: out.name,
          suggestion: out.suggestion,
          choice: 'new',
          trashed: out.trashed,
        });
        setName(out.suggestion);
      } else if (out.kind === 'saved') {
        onSaved(out.message);
        setClash(null);
        setName('');
        setSuits('');
        setNotes('');
        onOpenChange(false);
      } else setSaid(out.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => !busy && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Save as a look</DialogTitle>
          <DialogDescription>The styles for each part and every setting you moved, kept in your Library to use on any song.</DialogDescription>
        </DialogHeader>

        {loadFailed ? (
          <p className="text-sm" role="alert">
            Couldn&apos;t reach the Library to find where to save it: {loadFailed}
          </p>
        ) : !spaces ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" /> Finding where you can save it…
          </p>
        ) : !spaces.length ? (
          <p className="text-sm">There is no space you can add to. Your personal space shows up once you have used the Library page.</p>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={e => {
              e.preventDefault();
              if (sentence && !busy) void save();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={ids.name}>Name</Label>
              <Input
                id={ids.name}
                value={replacing ?? name}
                disabled={!!replacing}
                onChange={e => {
                  setName(e.target.value);
                  setClash(null);
                }}
                placeholder="Neon chant"
                maxLength={80}
                autoFocus
              />
            </div>

            {clash && (
              <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm" role="status">
                {clash.trashed ? (
                  <p>
                    A look called &ldquo;{clash.name}&rdquo; is in the {space?.name} space&apos;s trash in the Library, so this one can&apos;t take its name. It will be saved as a new look, &ldquo;
                    {name.trim() || clash.suggestion}&rdquo;. The old one can be restored or deleted on the Library page.
                  </p>
                ) : (
                  <p>
                    The {space?.name} space already has a look called &ldquo;
                    {clash.name}&rdquo;.
                  </p>
                )}
                {!clash.trashed && (
                  <RadioGroup value={clash.choice} onValueChange={choice => setClash({ ...clash, choice: choice as Clash['choice'] })} className="gap-2" aria-label="What to do">
                    <Label className="flex min-h-9 cursor-pointer items-center gap-2 font-normal">
                      <RadioGroupItem value="new" /> Save as a new look, &ldquo;
                      {name.trim() || clash.suggestion}&rdquo;
                    </Label>
                    <Label className="flex min-h-9 cursor-pointer items-center gap-2 font-normal">
                      <RadioGroupItem value="replace" /> Replace &ldquo;
                      {clash.name}&rdquo;
                    </Label>
                  </RadioGroup>
                )}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={ids.suits}>What it suits</Label>
              <Input id={ids.suits} value={suits} onChange={e => setSuits(e.target.value)} placeholder="A slow chant, a dark poster" maxLength={80} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={ids.notes}>Notes</Label>
              <Textarea id={ids.notes} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Anything to remember" className="h-20 resize-none" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={ids.madeOn}>Tuned on</Label>
              <Input id={ids.madeOn} value={madeOn} onChange={e => setMadeOn(e.target.value)} placeholder="The song it was made on" maxLength={80} aria-describedby={ids.madeOnHint} />
              <p id={ids.madeOnHint} className="text-xs text-muted-foreground">
                Everyone who can open the space sees this. Clear it to leave it out.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={ids.space}>Save it in</Label>
              <Select
                value={space?.id}
                onValueChange={id => {
                  setSpaceId(id);
                  setClash(null);
                }}
              >
                <SelectTrigger id={ids.space} className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {spaces.map(s => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.personal ? 'Personal (only you)' : `${s.name} (everyone on the project)`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {sentence && <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">{sentence}</p>}
            {held && (
              <p className="text-sm" role="status">
                {held}
              </p>
            )}
            {said && (
              <p className="text-sm" role="alert">
                {said}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={!sentence || busy}>
                {busy && <Loader2Icon className="size-4 animate-spin" />}
                {replacing ? `Replace ${replacing}` : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
