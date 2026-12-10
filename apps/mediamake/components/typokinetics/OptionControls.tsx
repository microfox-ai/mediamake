'use client';

import { useId, useState } from 'react';
import { RotateCcwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { optionValue, styleOf } from '@/lib/typokinetics/score';
import { cardOf, type CardOption } from '@/lib/typokinetics/shelf';
import { optionsSection, useTypokinetics } from './store';
import { rowName } from './ScoreRows';

/*
 * The options of the style the row in focus plays (its own, or the whole song's when it has none), one
 * control for each option its card lists. A change is live: new props on the playing video. A value
 * equal to the card's default is not kept in the score.
 */

/** An option's name as a person reads it: 'comet.speed' → 'Comet speed', 'heroEffect' → 'Hero effect'. */
const nameOf = (name: string) => {
  const words = name
    .split('.')
    .flatMap(part => part.replace(/([a-z])([A-Z])/g, '$1 $2').split(/\s+/))
    .map(w => w.toLowerCase());
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** A Select item can't hold the empty value: it stands for it. */
const EMPTY = '__none__';
const HEX = /^#[0-9a-f]{6}$/i;

/** A slider's step: whole numbers when the option's are, else a hundredth of its range. */
const stepOf = (o: CardOption) => {
  const whole = [o.default, o.min, o.max].every(v => typeof v !== 'number' || Number.isInteger(v));
  if (whole) return 1;
  const range = (o.max ?? 1) - (o.min ?? 0);
  return Number((range / 100).toPrecision(1)) || 0.01;
};

const shown = (value: unknown) => (typeof value === 'number' ? String(Number(value.toFixed(3))) : String(value));

/** A text, font or colour typed in: kept when the field is left or Enter is pressed. */
function TypedField({ id, value, placeholder, onCommit, valid = () => true }: { id: string; value: string; placeholder?: string; onCommit: (value: string) => void; valid?: (v: string) => boolean }) {
  const [text, setText] = useState(value);
  const commit = () => {
    if (text === value) return;
    if (valid(text)) onCommit(text);
    else setText(value);
  };
  return (
    <Input
      id={id}
      value={text}
      placeholder={placeholder}
      onChange={e => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setText(value);
      }}
      className="h-9"
    />
  );
}

function Control({ id, option, value, onChange }: { id: string; option: CardOption; value: unknown; onChange: (value: unknown) => void }) {
  const label = nameOf(option.name);
  switch (option.type) {
    case 'number': {
      const n = typeof value === 'number' ? value : Number(option.default);
      if (option.min === undefined || option.max === undefined)
        return (
          <TypedField
            key={String(n)}
            id={id}
            value={String(n)}
            valid={v => v.trim() !== '' && Number.isFinite(Number(v))}
            onCommit={v => onChange(Number(v))}
          />
        );
      return <Slider id={id} aria-label={label} min={option.min} max={option.max} step={stepOf(option)} value={[n]} onValueChange={([v]) => onChange(v)} className="py-2" />;
    }
    case 'choice': {
      const parts = option.name === 'heroEffect';
      const choices = (option.choices ?? []).filter(c => !parts || c === '' || cardOf(c)?.parts?.includes('heroEffect'));
      const labelOf = (c: string) => (c === '' ? (parts ? 'Its own' : 'None') : parts ? (cardOf(c)?.name ?? c) : c);
      return (
        <Select value={value === '' ? EMPTY : String(value)} onValueChange={v => onChange(v === EMPTY ? '' : v)}>
          <SelectTrigger id={id} className="h-9 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choices.map(c => (
              <SelectItem key={c || EMPTY} value={c || EMPTY}>
                {labelOf(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    case 'boolean':
      return <Switch id={id} aria-label={label} checked={value === true} onCheckedChange={on => onChange(on)} />;
    case 'colour': {
      const text = typeof value === 'string' ? value : '';
      return (
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label={`${label}: pick a colour`}
            value={HEX.test(text) ? text : '#000000'}
            onChange={e => onChange(e.target.value)}
            className="h-9 w-11 shrink-0 cursor-pointer rounded-md border bg-transparent p-1"
          />
          <TypedField key={text} id={id} value={text} placeholder={option.default === '' ? 'The video’s own' : '#rrggbb'} valid={v => v === '' || HEX.test(v)} onCommit={onChange} />
        </div>
      );
    }
    default:
      // font and text: typed
      return <TypedField key={String(value)} id={id} value={String(value ?? '')} onCommit={onChange} />;
  }
}

/** One option: its name and value, its control, what it does, and "Reset" when it differs from the card's. */
function Option({ option, value, onChange, onReset }: { option: CardOption; value: unknown; onChange: (value: unknown) => void; onReset: () => void }) {
  const id = useId();
  const differs = value !== option.default;
  // a heroEffect with no style to take one from has nothing to offer
  if (option.name === 'heroEffect' && !(option.choices ?? []).some(c => c !== '' && cardOf(c)?.parts?.includes('heroEffect'))) return null;
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-label={nameOf(option.name)}>
      <div className="flex min-h-8 items-center gap-2">
        <Label htmlFor={id} className="min-w-0 flex-1 truncate text-xs font-medium">{nameOf(option.name)}</Label>
        {option.type === 'number' && option.min !== undefined && <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{shown(value)}</span>}
        {differs && (
          <Button variant="ghost" size="sm" className="h-8 shrink-0 px-2 text-xs" onClick={onReset} aria-label={`Reset ${nameOf(option.name)}`}>
            Reset
          </Button>
        )}
      </div>
      <Control id={id} option={option} value={value} onChange={onChange} />
      {option.about && <p className="text-xs text-muted-foreground">{option.about}</p>}
    </div>
  );
}

export function OptionControls() {
  const focus = useTypokinetics(s => s.focus);
  const section = useTypokinetics(s => optionsSection(s.score, s.focus));
  const ref = useTypokinetics(s => s.score[section]);
  const setOption = useTypokinetics(s => s.setOption);
  const resetOptions = useTypokinetics(s => s.resetOptions);
  const id = styleOf(ref)?.id ?? null;
  const card = id ? cardOf(id) : undefined;

  if (!id) return <p className="text-xs text-muted-foreground">Pick a style to change its size, colours, font and timing here.</p>;
  if (!card) return <p className="text-xs text-muted-foreground">{id} is not on the shelf, so it has no options here. Pick another style for this row.</p>;
  const options = card.options ?? [];
  const values = options.map(o => optionValue(ref, o.name, o.default));
  const anyDiffers = options.some((o, i) => values[i] !== o.default);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-8 items-start gap-2">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">
          Options for <span className="font-medium text-foreground">{card.name}</span> · {rowName(focus)}
          {section !== focus && ' (this part has no style of its own: these change Default, the whole song)'}
        </p>
        {anyDiffers && (
          <Button variant="ghost" size="sm" className="h-8 shrink-0 px-2 text-xs" onClick={() => resetOptions()}>
            <RotateCcwIcon className="size-3.5" /> Reset all
          </Button>
        )}
      </div>
      {options.length ? (
        options.map((o, i) => <Option key={o.name} option={o} value={values[i]} onChange={v => setOption(o.name, v)} onReset={() => resetOptions([o.name])} />)
      ) : (
        <p className="text-xs text-muted-foreground">{card.name} has no options.</p>
      )}
    </div>
  );
}
