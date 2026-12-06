/**
 * A collection's config: what belongs to the whole collection rather than to one entry, such as a
 * songs collection's artist, the artist's description and photo, and the artist's store links
 * (docs/library.md › Config). Its fields come from the template (`Template.config`, else
 * CONFIG_FIELDS), are the same kinds as an entry's plus `media`, and nothing in them is required.
 * Keys no field names are kept too, as on an entry. Only the space's owner and its admins change
 * it; everyone who can read the collection reads it, and an AI filling an entry reads it first.
 *
 * Pure: ./store reads and writes.
 */
import { cleanFields, HISTORY_KEPT, type CollectionConfig, type FieldValue, type HistoryLine, type MediaValue, type Template, type TemplateField } from './index';

/** The config of a collection whose template names none. */
export const CONFIG_FIELDS: TemplateField[] = [
  { key: 'about', label: 'About this collection', kind: 'longtext', group: 'About', hint: 'What the collection is and who it is for, in a few lines' },
  { key: 'links', label: 'Links', kind: 'links', group: 'About', learns: 'platform', neverGuess: true, hint: 'Pages that belong to the whole collection: a channel, a store page, a profile' },
];

export const configFieldsOf = (template: Pick<Template, 'config'>): TemplateField[] => (template.config?.length ? template.config : CONFIG_FIELDS);

/** An empty config, before anyone saved one. */
export const emptyConfig = (): CollectionConfig => ({ fields: {}, extra: {}, rev: 0, updatedAt: '', updatedBy: '', history: [] });

/** What a config save sent, read against the config's fields (as an entry's save is: guided, never strict). */
export function cleanConfig(template: Template, input: unknown) {
  return cleanFields({ ...template, fields: configFieldsOf(template) }, input);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * The config after a save: only the keys that were sent change, and a cleared key goes. `rev` is
 * the one the change was read at: a config changed since then is not overwritten.
 */
export function applyConfig(
  current: CollectionConfig | undefined,
  cleaned: ReturnType<typeof cleanConfig>,
  by: string,
  at: string,
  rev?: number,
): { config: CollectionConfig; changes: HistoryLine['changes'] } | { error: string; status: number } {
  const before = current ?? emptyConfig();
  if (rev !== undefined && rev !== before.rev) return { error: `The config changed since you read it (now at ${before.rev}, you read ${rev}): read it again`, status: 409 };
  const fields = { ...before.fields };
  const extra = { ...before.extra };
  const changes: HistoryLine['changes'] = [];
  for (const [key, value] of Object.entries(cleaned.fields)) {
    if (same(fields[key], value)) continue;
    changes.push({ what: key, ...(fields[key] !== undefined && { from: fields[key] }), to: value });
    fields[key] = value;
  }
  for (const [key, value] of Object.entries(cleaned.extra)) {
    if (same(extra[key], value)) continue;
    changes.push({ what: key, ...(extra[key] !== undefined && { from: extra[key] }), to: value });
    extra[key] = value;
  }
  for (const key of cleaned.cleared) {
    if (fields[key] !== undefined) {
      changes.push({ what: key, from: fields[key] });
      delete fields[key];
    } else if (extra[key] !== undefined) {
      changes.push({ what: key, from: extra[key] });
      delete extra[key];
    }
  }
  if (!changes.length) return { config: before, changes };
  const history = [{ at, by, changes }, ...before.history].slice(0, HISTORY_KEPT);
  return { config: { fields, extra, rev: before.rev + 1, updatedAt: at, updatedBy: by, history }, changes };
}

/** A value in a few words, for the question before a save and for the guide. */
export function configValueLine(field: Pick<TemplateField, 'kind'> | undefined, value: unknown): string {
  if (value === undefined || value === null || value === '') return '(empty)';
  if (field?.kind === 'media') return (value as MediaValue).name ?? 'a file';
  if (field?.kind === 'links' && Array.isArray(value)) return (value as { platform: string; url: string }[]).map(link => `${link.platform} ${link.url}`).join(', ');
  if (field?.kind === 'longtext' && typeof value === 'string') return value.length > 80 ? `${value.slice(0, 77).trim()}…` : value;
  if (Array.isArray(value)) return value.map(item => (typeof item === 'object' ? JSON.stringify(item) : String(item))).join(', ');
  if (typeof value === 'object') return Object.entries(value as Record<string, unknown>).map(([key, v]) => `${key} ${Array.isArray(v) ? v.join(', ') : v}`).join('; ');
  return String(value);
}

/**
 * The one sentence to ask before a config is saved, with what would change:
 * `Change the config of the Songs collection of the Get Into Zone space (cloud)? Artist name: (empty) → Get Into Zone`.
 */
export function configAsk(input: { collection: string; space: string; template: Template; changes: HistoryLine['changes'] }): string {
  const byKey = new Map(configFieldsOf(input.template).map(field => [field.key, field]));
  const lines = input.changes.map(change => {
    const field = byKey.get(change.what);
    return `${field?.label ?? change.what}: ${configValueLine(field, change.from)} → ${configValueLine(field, change.to)}`;
  });
  return `Change the config of the ${input.collection} collection of the ${input.space} space (cloud)?${lines.length ? `\n${lines.join('\n')}` : ' Nothing would change.'}`;
}

/** The config as an AI reads it beside the guide: one line a value set, by group. */
export function configText(template: Template, config: CollectionConfig | undefined): string {
  const fields = configFieldsOf(template);
  const set = fields.filter(field => config?.fields[field.key] !== undefined);
  const extra = Object.entries(config?.extra ?? {});
  if (!set.length && !extra.length) return '';
  const lines = ['## This collection’s config', '', 'True of every entry: use it, never copy it into each entry.', ''];
  for (const field of set) lines.push(`- ${field.label} (\`${field.key}\`): ${configValueLine(field, config!.fields[field.key])}`);
  for (const [key, value] of extra) lines.push(`- ${key}: ${configValueLine(undefined, value)}`);
  return lines.join('\n');
}

/** The media values a config holds, by key: what the store checks and signs links for. */
export function configMedia(template: Template, values: Record<string, FieldValue>): [string, MediaValue][] {
  return configFieldsOf(template)
    .filter(field => field.kind === 'media' && values[field.key])
    .map(field => [field.key, values[field.key] as MediaValue]);
}
