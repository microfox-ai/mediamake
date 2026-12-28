/**
 * What a person can adjust on a look while they try it: a style's own options (its card lists them),
 * and a plain layout's size, place and capitals. A setting that differs from the look's own is kept in
 * the browser by the look's key, and written into the cart's prompt under the look, so the AI builds
 * what was seen. Fonts are never a setting: the page's font is for trying only, and the fonts of a
 * video are picked as a font mix.
 */
import type { Look } from './catalog';
import { layoutOf, type Layout } from './layouts';
import { cardOf, type CardOption } from './shelf';

export const SETTINGS_KEY = 'mediamake:typokinetics-settings';

export type Setting = Omit<CardOption, 'type'> & {
  type: Exclude<CardOption['type'], 'font'>;
  /** The name a person reads, when the option's own name isn't one. */
  label?: string;
  /** What follows a number: '%'. */
  unit?: string;
  /** How a choice reads, when its own word isn't one. */
  choiceLabels?: Record<string, string>;
  /** The setting as a line of the prompt, when "name: value" would not say it. */
  say?: (value: unknown) => string;
};

/** A look's changed settings, by setting name. */
export type Values = Record<string, unknown>;
/** Every look's changed settings, by the look's key. */
export type AllValues = Record<string, Values>;

/** An option's name as a person reads it: 'comet.speed' → 'Comet speed', 'heroEffect' → 'Hero effect'. */
export const nameOf = (name: string): string => {
  const text = name
    .split('.')
    .flatMap(part => part.replace(/([a-z])([A-Z])/g, '$1 $2').split(/\s+/))
    .map(word => word.toLowerCase())
    .join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const labelOf = (setting: Setting): string => setting.label ?? nameOf(setting.name);

/* ---------- Which settings a look has ---------- */

/** A plain layout's settings: the page applies them to the layout's own plan (`tuneShots`). */
export const layoutSettings = (layout: Layout): Setting[] => [
  {
    name: 'size',
    label: 'Text size',
    type: 'number',
    default: 100,
    min: 50,
    max: 160,
    unit: '%',
    about: 'Bigger or smaller than the layout sets its words. It stops growing where the words would leave the frame.',
    say: value => `Text size: ${value}% of the size this layout gives its words.`,
  },
  {
    name: 'lift',
    label: 'Up or down',
    type: 'number',
    default: 0,
    min: -30,
    max: 30,
    unit: '%',
    about: 'Above 0 moves the words up, below 0 moves them down, by that share of the frame’s height.',
    say: value => `Place: moved ${Number(value) > 0 ? 'up' : 'down'} by ${Math.abs(Number(value))}% of the frame's height from where this layout puts the words.`,
  },
  {
    name: 'caps',
    label: 'Capitals',
    type: 'boolean',
    default: !!layout.caps,
    about: 'Every word in capitals.',
    say: value => (value ? 'Capitals: every word is set in capitals.' : 'Capitals: the words keep their own letters, not all capitals.'),
  },
];

/** A style's settings: the options its card lists, without its fonts. */
const styleSettings = (id: string): Setting[] =>
  (cardOf(id)?.options ?? []).flatMap((option): Setting[] => {
    if (option.type === 'font') return [];
    if (option.name !== 'heroEffect') return [{ ...option, type: option.type }];
    // a hero effect is borrowed from another style: only the styles that lend one can be chosen
    const lenders = (option.choices ?? []).filter(choice => choice === '' || cardOf(choice)?.parts?.includes('heroEffect'));
    if (!lenders.some(choice => choice !== '')) return [];
    return [{ ...option, type: 'choice', choices: lenders, choiceLabels: Object.fromEntries(lenders.map(choice => [choice, choice === '' ? 'Its own' : (cardOf(choice)?.name ?? choice)])) }];
  });

export const settingsOf = (look: Look): Setting[] => {
  if (look.style) return styleSettings(look.style);
  const layout = look.layout ? layoutOf(look.layout) : undefined;
  return layout ? layoutSettings(layout) : [];
};

/* ---------- Values ---------- */

const HEX = /^#[0-9a-f]{6}$/i;

/** Whether a value is one the setting can hold. */
export const fits = (setting: Setting, value: unknown): boolean => {
  switch (setting.type) {
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) && (setting.min === undefined || value >= setting.min) && (setting.max === undefined || value <= setting.max);
    case 'boolean':
      return typeof value === 'boolean';
    case 'choice':
      return typeof value === 'string' && (setting.choices ?? []).includes(value);
    case 'colour':
      return typeof value === 'string' && (value === '' || HEX.test(value));
    default:
      return typeof value === 'string' && value.length <= 200;
  }
};

/** The setting's value: the changed one when it is one the setting can hold, else the look's own. */
export const valueOf = (setting: Setting, values: Values | undefined): unknown => {
  const value = values?.[setting.name];
  return value !== undefined && fits(setting, value) ? value : setting.default;
};

/** The settings that differ from the look's own, each with its value. */
export const changedOf = (look: Look, values: Values | undefined): { setting: Setting; value: unknown }[] =>
  values ? settingsOf(look).flatMap(setting => (valueOf(setting, values) !== setting.default ? [{ setting, value: valueOf(setting, values) }] : [])) : [];

/** The same as a plain record, by setting name: what a style is drawn with. */
export const changedValues = (look: Look, values: Values | undefined): Values => Object.fromEntries(changedOf(look, values).map(({ setting, value }) => [setting.name, value]));

const without = <T,>(record: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));

/** All values with one setting of a look set; a value equal to the look's own, or one it can't hold, is not kept. */
export const setValue = (all: AllValues, look: Look, name: string, value: unknown): AllValues => {
  const setting = settingsOf(look).find(one => one.name === name);
  if (!setting) return all;
  const rest = without(all[look.key] ?? {}, name);
  const values = fits(setting, value) && value !== setting.default ? { ...rest, [name]: value } : rest;
  const others = without(all, look.key);
  return Object.keys(values).length ? { ...others, [look.key]: values } : others;
};

/** All values with a look's settings (or only the named ones) back to its own. */
export const resetValues = (all: AllValues, key: string, names?: string[]): AllValues => {
  if (!all[key]) return all;
  const { [key]: values, ...others } = all;
  const kept = names ? Object.fromEntries(Object.entries(values).filter(([name]) => !names.includes(name))) : {};
  return Object.keys(kept).length ? { ...others, [key]: kept } : others;
};

/* ---------- In words ---------- */

/** A value as a person reads it. */
export const shown = (setting: Setting, value: unknown): string => {
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (typeof value === 'number') return `${Number(value.toFixed(3))}${setting.unit ?? ''}`;
  if (value === '') return setting.type === 'colour' ? "the video's own" : 'none';
  return setting.choiceLabels?.[String(value)] ?? String(value);
};

/** The changed settings as lines of the cart's prompt; none when the look is as it comes. */
export const settingLines = (look: Look, values: Values | undefined): string[] =>
  changedOf(look, values).map(({ setting, value }) =>
    setting.say ? `- ${setting.say(value)}` : `- ${labelOf(setting)} (\`${setting.name}\`): ${shown(setting, value)} (its own: ${shown(setting, setting.default)}).`,
  );

/* ---------- Stored ---------- */

const LOOK_KEY = /^(effect|sentence|layout)\/[a-z][a-z0-9-]{0,79}$/;
const MOST_LOOKS = 200;
const MOST_VALUES = 80;

/** Stored settings, checked: a look's key to a few plain values. What a setting can hold is checked when it is read. `now` reads a key as the page has the looks now. */
export const parseSettings = (text: string | null, now: (key: string) => string = key => key): AllValues => {
  if (!text) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: AllValues = {};
  for (const [stored, values] of Object.entries(raw as Record<string, unknown>).slice(0, MOST_LOOKS)) {
    if (!LOOK_KEY.test(stored) || !values || typeof values !== 'object' || Array.isArray(values)) continue;
    const key = now(stored);
    if (!LOOK_KEY.test(key) || key in out) continue;
    const kept = Object.entries(values as Record<string, unknown>)
      .filter(([name, value]) => /^[A-Za-z][A-Za-z0-9.]{0,59}$/.test(name) && (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= 200)))
      .slice(0, MOST_VALUES);
    if (kept.length) out[key] = Object.fromEntries(kept);
  }
  return out;
};
