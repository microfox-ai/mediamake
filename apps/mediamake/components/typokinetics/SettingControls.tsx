'use client';

import { useId, useMemo, useState } from 'react';
import { RotateCcwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import type { Look } from '@/lib/typokinetics/catalog';
import { labelOf, nameOf, settingsOf, shown, valueOf, type Setting } from '@/lib/typokinetics/settings';
import { useSelector } from './selector-store';

/*
 * The settings of the open look, one control for each: a style's own options (its card lists them),
 * or a plain layout's size, place and capitals. A change shows at once in the look's picture, and a
 * setting that differs from the look's own is written into the cart's prompt under it. Fonts are not
 * here: the font a look is tried in is the page's, and is never copied.
 */

/** A Select item can't hold the empty value: it stands for it. */
const EMPTY = '__none__';
const HEX = /^#[0-9a-f]{6}$/i;

/** A slider's step: whole numbers when the setting's are, else a hundredth of its range. */
const stepOf = (setting: Setting) => {
  const whole = [setting.default, setting.min, setting.max].every(value => typeof value !== 'number' || Number.isInteger(value));
  if (whole) return 1;
  const range = (setting.max ?? 1) - (setting.min ?? 0);
  return Number((range / 100).toPrecision(1)) || 0.01;
};

/** A text or colour typed in: kept when the field is left or Enter is pressed. */
function TypedField({ id, value, placeholder, onCommit, valid = () => true }: { id: string; value: string; placeholder?: string; onCommit: (value: string) => void; valid?: (value: string) => boolean }) {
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
      className="h-8 text-xs"
    />
  );
}

function Control({ id, label, setting, value, onChange }: { id: string; label: string; setting: Setting; value: unknown; onChange: (value: unknown) => void }) {
  switch (setting.type) {
    case 'number': {
      const n = typeof value === 'number' ? value : Number(setting.default);
      if (setting.min === undefined || setting.max === undefined)
        return <TypedField key={String(n)} id={id} value={String(n)} valid={text => text.trim() !== '' && Number.isFinite(Number(text))} onCommit={text => onChange(Number(text))} />;
      return <Slider id={id} aria-label={label} min={setting.min} max={setting.max} step={stepOf(setting)} value={[n]} onValueChange={([next]) => onChange(next)} className="py-1.5" />;
    }
    case 'choice':
      return (
        <Select value={value === '' ? EMPTY : String(value)} onValueChange={next => onChange(next === EMPTY ? '' : next)}>
          <SelectTrigger id={id} size="sm" className="h-8 w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(setting.choices ?? []).map(choice => (
              <SelectItem key={choice || EMPTY} value={choice || EMPTY}>
                {setting.choiceLabels?.[choice] ?? (choice === '' ? 'None' : choice)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    case 'boolean':
      return null; // its switch sits beside its name
    case 'colour': {
      const text = typeof value === 'string' ? value : '';
      return (
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label={`${label}: pick a colour`}
            value={HEX.test(text) ? text : '#000000'}
            onChange={e => onChange(e.target.value)}
            className="h-8 w-10 shrink-0 cursor-pointer rounded-md border bg-transparent p-1"
          />
          <TypedField key={text} id={id} value={text} placeholder={setting.default === '' ? 'The video’s own' : '#rrggbb'} valid={next => next === '' || HEX.test(next)} onCommit={onChange} />
        </div>
      );
    }
    default:
      return <TypedField key={String(value)} id={id} value={String(value ?? '')} onCommit={onChange} />;
  }
}

/** One setting: its name and value, its control, what it does, and "Reset" when it differs from the look's own. */
function Row({ look, setting, label }: { look: Look; setting: Setting; label: string }) {
  const id = useId();
  const value = useSelector(s => valueOf(setting, s.settings[look.key]));
  const setSetting = useSelector(s => s.setSetting);
  const resetSettings = useSelector(s => s.resetSettings);
  const differs = value !== setting.default;
  const onChange = (next: unknown) => setSetting(look, setting.name, next);
  return (
    <div className="flex flex-col gap-1" role="group" aria-label={label}>
      <div className="flex min-h-7 items-center gap-2">
        <Label htmlFor={id} className="min-w-0 flex-1 truncate text-xs font-medium">
          {label}
        </Label>
        {setting.type === 'number' && setting.min !== undefined && <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{shown(setting, value)}</span>}
        {differs && (
          <Button variant="ghost" size="sm" className="h-6 shrink-0 px-1.5 text-[11px] text-muted-foreground" onClick={() => resetSettings(look.key, [setting.name])} aria-label={`Reset ${label}`}>
            Reset
          </Button>
        )}
        {setting.type === 'boolean' && <Switch id={id} aria-label={label} checked={value === true} onCheckedChange={onChange} />}
      </div>
      <Control id={id} label={label} setting={setting} value={value} onChange={onChange} />
      {setting.about && <p className="text-[11px] leading-snug text-muted-foreground">{setting.about}</p>}
    </div>
  );
}

/** The settings in the order the look lists them, the ones that share a first word ('glow.radius', 'glow.lit') under it. */
const grouped = (settings: Setting[]): { group: string | null; rows: { setting: Setting; label: string }[] }[] => {
  const out: { group: string | null; rows: { setting: Setting; label: string }[] }[] = [];
  for (const setting of settings) {
    const [head, ...rest] = setting.name.split('.');
    const group = rest.length ? head : null;
    const last = out[out.length - 1];
    const row = { setting, label: setting.label ?? (rest.length ? nameOf(rest.join('.')) : labelOf(setting)) };
    if (last && last.group === group) last.rows.push(row);
    else out.push({ group, rows: [row] });
  }
  return out;
};

export function SettingControls({ look }: { look: Look }) {
  const settings = useMemo(() => settingsOf(look), [look]);
  const changed = useSelector(s => {
    const values = s.settings[look.key];
    return values ? settings.filter(setting => valueOf(setting, values) !== setting.default).length : 0;
  });
  const resetSettings = useSelector(s => s.resetSettings);
  const groups = useMemo(() => grouped(settings), [settings]);

  if (!settings.length) return <p className="text-xs text-muted-foreground">{look.name} has nothing to adjust.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-7 items-center gap-2">
        <p className="min-w-0 flex-1 text-[11px] text-muted-foreground" aria-live="polite">
          {changed ? `${changed} changed: written into the prompt.` : 'A setting you change is written into the prompt.'}
        </p>
        {changed > 0 && (
          <Button variant="ghost" size="sm" className="h-7 shrink-0 gap-1 px-2 text-xs" onClick={() => resetSettings(look.key)}>
            <RotateCcwIcon className="size-3" /> Reset all
          </Button>
        )}
      </div>
      {groups.map((group, n) => (
        <div key={`${group.group ?? ''}-${n}`} className="flex flex-col gap-3">
          {group.group && <h4 className="border-t pt-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{nameOf(group.group)}</h4>}
          {group.rows.map(row => (
            <Row key={row.setting.name} look={look} setting={row.setting} label={row.label} />
          ))}
        </div>
      ))}
    </div>
  );
}
