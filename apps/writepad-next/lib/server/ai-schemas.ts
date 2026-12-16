import { z } from 'zod';
import { PROVIDERS } from './ai/providers';

export const providerEnum = z.enum(PROVIDERS);
const keyInfo = z.object({ set: z.boolean(), last4: z.string(), savedAt: z.string() });
export const aiSettingsOut = z.object({
  preferredProvider: providerEnum.nullable(), model: z.string(), autocompleteModel: z.string(), alternativesModel: z.string(),
  keys: z.object({ anthropic: keyInfo, openai: keyInfo, google: keyInfo }),
  suggestions: z.record(z.string(), z.object({ fast: z.string(), strong: z.string(), all: z.array(z.string()) })),
});
const modelName = z.string().trim().max(100).regex(/^[A-Za-z0-9._:/-]*$/, 'Model ids use letters, numbers and . _ : / -');
export const aiSettingsPatch = z.strictObject({ preferredProvider: providerEnum.nullable().optional(), model: modelName.optional(), autocompleteModel: modelName.optional(), alternativesModel: modelName.optional() });
