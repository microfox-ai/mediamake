import { z } from 'zod';
import { aiSettingsOut, providerEnum } from '@/lib/server/ai-schemas';
import { makeCtx } from '@/lib/server/ctx';
import { defineRoute } from '@/lib/server/route';
import { deleteProviderKey, setProviderKey } from '@/lib/server/services/ai-settings';

/** The key goes in once and is never returned: the response only says it is set and its last 4 characters. */
export const PUT = defineRoute({
  params: z.strictObject({ provider: providerEnum }),
  body: z.strictObject({ key: z.string().min(8).max(400) }),
  output: aiSettingsOut,
  handler: async ({ principal, params, body }) => setProviderKey(makeCtx(principal), params.provider, body.key),
});

export const DELETE = defineRoute({
  params: z.strictObject({ provider: providerEnum }),
  output: aiSettingsOut,
  handler: async ({ principal, params }) => deleteProviderKey(makeCtx(principal), params.provider),
});
