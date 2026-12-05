import { z } from 'zod';

/** Allowed words per trait group (traits.json). */
export type Traits = Record<string, string[]>;

const httpsUrl = z.string().url().refine((u) => u.startsWith('https://'), 'must be an https link');

const OptionSchema = z
  .object({
    name: z.string().min(1),
    type: z.enum(['number', 'colour', 'font', 'choice', 'boolean', 'text']),
    default: z.union([z.number(), z.string(), z.boolean()]),
    min: z.number().optional(),
    max: z.number().optional(),
    choices: z.array(z.string()).optional(),
    about: z.string().optional(),
  })
  .strict();

/** Groups that take a single word; every other group takes a list. */
const SINGLE = ['unit', 'build', 'lead', 'drivenBy'];

export const CardSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    name: z.string().min(1),
    about: z.string().min(1),
    from: z.string().optional(),
    skill: z.string().optional(),
    traits: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
    tags: z.array(z.string()).optional(),
    suits: z.array(z.string()).optional(),
    needs: z.array(z.string()).optional(),
    scripts: z.array(z.string()).default(['latin']),
    options: z.array(OptionSchema).optional(),
    parts: z.array(z.enum(['heroEffect', 'layout'])).optional(),
    sample: z.object({ video: httpsUrl, poster: httpsUrl.optional() }).strict().optional(),
    references: z
      .object({
        pins: z.array(z.string()).optional(),
        made: z.array(z.object({ title: z.string(), url: z.string().optional() }).strict()).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type Card = z.infer<typeof CardSchema>;

/** Checks a card's JSON against the format and the vocabulary; throws an Error naming the field at fault. */
export const parseCard = (json: unknown, traits: Traits): Card => {
  const parsed = CardSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = [...issue.path].join('.') || (issue.code === 'unrecognized_keys' ? issue.keys.join(', ') : 'card');
    throw new Error(`card ${where}: ${issue.message}`);
  }
  const card = parsed.data;
  for (const [group, value] of Object.entries(card.traits ?? {})) {
    const allowed = traits[group];
    if (!allowed) throw new Error(`traits ${group}: not a trait group (${Object.keys(traits).join(', ')})`);
    const words = Array.isArray(value) ? value : [value];
    if (SINGLE.includes(group) && Array.isArray(value)) throw new Error(`traits ${group}: takes a single word`);
    if (!SINGLE.includes(group) && !Array.isArray(value)) throw new Error(`traits ${group}: takes a list of words`);
    for (const word of words) {
      if (!allowed.includes(word)) throw new Error(`traits ${group}: "${word}" is not one of ${allowed.join(', ')}`);
    }
  }
  return card;
};
